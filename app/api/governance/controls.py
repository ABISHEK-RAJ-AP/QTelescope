"""Booking rules, quotas, rate card and usage (reservations workspace)."""
from __future__ import annotations

import csv
import io
from datetime import datetime, timezone
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import role_has_permission
from app.core.rbac import get_current_role, get_current_username, rbac_enforced
from app.core.tenant import get_current_tenant
from app.models.entities import BackendModel
from app.services import governance_controls as controls
from app.services.governance_reservations import list_reservations

router = APIRouter(prefix="/controls", tags=["governance"])


def _require(perm: str, role: str) -> None:
    if rbac_enforced() and not role_has_permission(role, perm):
        raise HTTPException(status_code=403, detail=f"Permission denied: {perm}")


class Rules(BaseModel):
    min_minutes: Optional[float] = Field(default=None, ge=1, le=10080)
    max_hours: Optional[float] = Field(default=None, ge=0.25, le=720)
    min_notice_hours: Optional[float] = Field(default=None, ge=0, le=720)
    max_advance_days: Optional[float] = Field(default=None, ge=1, le=730)
    buffer_minutes: Optional[float] = Field(default=None, ge=0, le=1440)
    max_open_per_project: Optional[int] = Field(default=None, ge=1, le=1000)
    require_project: bool = False
    block_double_booking: bool = False
    no_self_approval: bool = False


class Quota(BaseModel):
    project_id: str = Field(min_length=1, max_length=128)
    dimension: Literal["reservation_hours_month", "qpu_seconds_month", "jobs_day"]
    limit: float = Field(ge=0, le=1e9)
    mode: Literal["block", "warn"] = "block"


class Blackout(BaseModel):
    resource_ref: str = Field(min_length=1, max_length=256)
    start: str = Field(min_length=1, max_length=64)
    end: str = Field(min_length=1, max_length=64)
    reason: str = Field(default="Maintenance", max_length=200)


class Rates(BaseModel):
    currency: str = Field(default="INR", pattern="^[A-Z]{3}$")
    per_reservation_hour: Optional[float] = Field(default=None, ge=0, le=1e9)
    per_qpu_second: Optional[float] = Field(default=None, ge=0, le=1e9)
    per_1k_shots: Optional[float] = Field(default=None, ge=0, le=1e9)


class DeviceSetting(BaseModel):
    bookable: bool = True
    max_hours: Optional[float] = Field(default=None, ge=0.25, le=720)
    location: str = Field(default="", max_length=120)
    contact: str = Field(default="", max_length=120)
    notes: str = Field(default="", max_length=500)
    access_instructions: str = Field(default="", max_length=1000)


class PolicyIn(BaseModel):
    devices: Dict[str, DeviceSetting] = Field(default_factory=dict, max_length=500)
    rules: Rules = Field(default_factory=Rules)
    quotas: List[Quota] = Field(default_factory=list, max_length=500)
    blackouts: List[Blackout] = Field(default_factory=list, max_length=200)
    rates: Rates = Field(default_factory=Rates)
    warn_pct: int = Field(default=80, ge=1, le=100)


class CheckIn(BaseModel):
    resource_ref: str = Field(min_length=1, max_length=256)
    project_id: Optional[str] = Field(default=None, max_length=128)
    window_start: str = Field(min_length=1, max_length=64)
    window_end: str = Field(min_length=1, max_length=64)
    reservation_id: Optional[str] = Field(default=None, max_length=64)
    approving: bool = False


@router.get("/policy")
def get_policy(role: str = Depends(get_current_role), tenant_id: str = Depends(get_current_tenant)) -> Dict[str, Any]:
    _require("reservations:read", role)
    return {
        "policy": controls.load_policy(tenant_id),
        "can_edit": not rbac_enforced() or role_has_permission(role, "reservations:manage"),
    }


@router.put("/policy")
def put_policy(body: PolicyIn, role: str = Depends(get_current_role), tenant_id: str = Depends(get_current_tenant)) -> Dict[str, Any]:
    _require("reservations:manage", role)
    for window in body.blackouts:
        start, end = controls.utc(window.start), controls.utc(window.end)
        if not start or not end or end <= start:
            raise HTTPException(status_code=400, detail="Each blocked period needs an end after its start.")
    keys = [(q.project_id, q.dimension) for q in body.quotas]
    if len(keys) != len(set(keys)):
        raise HTTPException(status_code=400, detail="One limit per project and measure.")
    return {"policy": controls.save_policy(tenant_id, body.model_dump()), "can_edit": True}


@router.post("/check")
def check_booking(body: CheckIn, role: str = Depends(get_current_role), tenant_id: str = Depends(get_current_tenant)) -> Dict[str, Any]:
    """Would this booking be accepted? Changes nothing."""
    _require("reservations:read", role)
    found = controls.violations(controls.load_policy(tenant_id), body.model_dump(), list_reservations(tenant_id), approving=body.approving)
    return {"allowed": not found, "violations": found}


@router.get("/access-check")
def access_check(
    resource_ref: str = Query(min_length=1, max_length=256),
    project_id: str = Query(min_length=1, max_length=128),
    role: str = Depends(get_current_role),
    tenant_id: str = Depends(get_current_tenant),
) -> Dict[str, Any]:
    """For the system that runs jobs: does this project hold this device right now?"""
    _require("reservations:read", role)
    now = datetime.now(timezone.utc)
    for row in list_reservations(tenant_id, state="active", resource_ref=resource_ref):
        start, end = controls.utc(row.get("window_start")), controls.utc(row.get("window_end"))
        if row.get("project_id") == project_id and start and end and start <= now < end:
            return {"allowed": True, "reservation_id": row["reservation_id"], "until": end.isoformat()}
    return {"allowed": False, "reservation_id": None, "until": None}


@router.get("/resources")
def resources(db: Session = Depends(get_db), role: str = Depends(get_current_role)) -> Dict[str, Any]:
    _require("reservations:read", role)
    return {"items": [
        {"backend_id": b.backend_id, "name": b.backend_name or b.backend_id, "qubits": b.qubit_count,
         "provider_id": b.provider_id, "modality": b.qpu_modality, "status": b.operational_status}
        for b in db.query(BackendModel).order_by(BackendModel.backend_name)
    ]}


def _usage(db: Session, tenant_id: str, days: int) -> Dict[str, Any]:
    return controls.usage(db, controls.load_policy(tenant_id), list_reservations(tenant_id), days=days)


@router.get("/usage")
def usage(
    days: int = Query(30, ge=1, le=366),
    db: Session = Depends(get_db),
    role: str = Depends(get_current_role),
    tenant_id: str = Depends(get_current_tenant),
) -> Dict[str, Any]:
    _require("metering:read", role)
    return _usage(db, tenant_id, days)


@router.get("/usage.csv", response_class=PlainTextResponse)
def usage_csv(
    days: int = Query(30, ge=1, le=366),
    db: Session = Depends(get_db),
    role: str = Depends(get_current_role),
    tenant_id: str = Depends(get_current_tenant),
    _: str = Depends(get_current_username),
) -> str:
    _require("metering:read", role)
    body = _usage(db, tenant_id, days)
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["project", "booked_hours", "jobs", "qpu_seconds", "shots", "estimated_cost", "currency", "days"])
    for p in body["projects"]:
        name = p["project_id"]
        # Stop spreadsheet programs reading a project name as a formula.
        if name.startswith(("=", "+", "-", "@")):
            name = "'" + name
        writer.writerow([name, p["booked_hours"], p["jobs"], p["qpu_seconds"], p["shots"], p["estimated_cost"], body["currency"], days])
    return buf.getvalue()
