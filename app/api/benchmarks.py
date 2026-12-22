"""Benchmarks: figures computed from stored calibration data, plus results you import.

Nothing here runs a circuit. Error-correction figures exist only when imported.
"""
from __future__ import annotations

import json
import threading
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from statistics import median
from typing import Any, Dict, List, Literal, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.permissions import role_has_permission
from app.core.rbac import get_current_role, get_current_username, rbac_enforced
from app.core.tenant import get_current_tenant
from app.models.entities import BackendModel, GateTelemetryModel, QubitTelemetryModel

router = APIRouter(prefix="/benchmarks", tags=["Benchmarks"])

_STORE = Path(__file__).resolve().parents[2] / "data" / "benchmark_results.json"
_LOCK = threading.Lock()
_MAX_ROWS = 5000
METRICS = ("readout_error", "error_1q", "error_2q", "t1_us", "t2_us")


def _require(perm: str, role: str) -> None:
    if rbac_enforced() and not role_has_permission(role, perm):
        raise HTTPException(status_code=403, detail=f"Permission denied: {perm}")


class Result(BaseModel):
    kind: Literal["benchmark", "qec"]
    backend_id: str = Field(min_length=1, max_length=256)
    name: str = Field(min_length=1, max_length=80)
    value: float = Field(ge=-1e15, le=1e15, allow_inf_nan=False)
    unit: str = Field(default="", max_length=24)
    higher_is_better: bool = True
    measured_at: datetime
    source: str = Field(default="", max_length=200)
    notes: str = Field(default="", max_length=500)
    # Error correction only. value is the logical error rate per round.
    distance: Optional[int] = Field(default=None, ge=2, le=199)
    rounds: Optional[int] = Field(default=None, ge=1, le=10_000_000)
    decoder: str = Field(default="", max_length=80)
    # Logical error rates compare only like with like: same code and same decoder setup.
    code: str = Field(default="", max_length=80)
    decoder_setup: str = Field(default="", max_length=120)
    shots: Optional[int] = Field(default=None, ge=1, le=10**12)
    latency_us: Optional[float] = Field(default=None, ge=0, le=1e12)


class ResultsIn(BaseModel):
    items: List[Result] = Field(min_length=1, max_length=500)


def _read() -> List[Dict[str, Any]]:
    try:
        return json.loads(_STORE.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        return []


def _write(rows: List[Dict[str, Any]]) -> None:
    _STORE.parent.mkdir(parents=True, exist_ok=True)
    tmp = _STORE.with_suffix(".tmp")
    tmp.write_text(json.dumps(rows, indent=1), encoding="utf-8")
    tmp.replace(_STORE)


def _samples(db: Session, backend_id: str, since: datetime) -> Dict[str, List[tuple]]:
    """(timestamp, key, value) per metric. Missing values are skipped, never filled."""
    out: Dict[str, List[tuple]] = {m: [] for m in METRICS}
    qubits = db.query(QubitTelemetryModel).filter(
        QubitTelemetryModel.backend_id == backend_id, QubitTelemetryModel.timestamp >= since)
    for r in qubits:
        for metric, value in (("readout_error", r.readout_error), ("t1_us", r.t1), ("t2_us", r.t2)):
            if value is not None:
                out[metric].append((r.timestamp, r.qubit_index, float(value)))
    gates = db.query(GateTelemetryModel).filter(
        GateTelemetryModel.backend_id == backend_id, GateTelemetryModel.timestamp >= since)
    for r in gates:
        if r.gate_error is not None and isinstance(r.qubits, list) and len(r.qubits) in (1, 2):
            key = (r.gate_name, tuple(r.qubits))
            out["error_1q" if len(r.qubits) == 1 else "error_2q"].append((r.timestamp, key, float(r.gate_error)))
    return out


def _latest_median(samples: List[tuple]) -> Dict[str, Any]:
    newest: Dict[Any, tuple] = {}
    for stamp, key, value in samples:
        if key not in newest or stamp > newest[key][0]:
            newest[key] = (stamp, value)
    if not newest:
        return {"median": None, "count": 0, "measured_at": None}
    return {
        "median": median(v for _, v in newest.values()),
        "count": len(newest),
        "measured_at": max(s for s, _ in newest.values()).isoformat(),
    }


@router.get("/summary")
def summary(db: Session = Depends(get_db), role: str = Depends(get_current_role)) -> Dict[str, Any]:
    _require("telemetry:read", role)
    since = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=7)
    items = []
    for b in db.query(BackendModel).filter(BackendModel.is_hidden.is_(False)).order_by(BackendModel.backend_name):
        data = _samples(db, b.backend_id, since)
        items.append({
            "backend_id": b.backend_id, "name": b.backend_name or b.backend_id, "provider_id": b.provider_id,
            "modality": b.qpu_modality, "qubits": b.qubit_count,
            "quantum_volume": b.quantum_volume, "clops": b.clops,
            "metrics": {m: _latest_median(data[m]) for m in METRICS},
        })
    return {"items": items, "window_days": 7}


@router.get("/history")
def history(
    backend_id: str = Query(min_length=1, max_length=256),
    metric: str = Query("error_2q", max_length=32),
    days: int = Query(30, ge=1, le=180),
    db: Session = Depends(get_db),
    role: str = Depends(get_current_role),
) -> Dict[str, Any]:
    _require("telemetry:read", role)
    if metric not in METRICS:
        raise HTTPException(status_code=400, detail="Unknown metric.")
    since = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(days=days)
    by_day: Dict[str, List[float]] = {}
    for stamp, _, value in _samples(db, backend_id, since)[metric]:
        by_day.setdefault(stamp.date().isoformat(), []).append(value)
    return {"points": [{"day": d, "median": median(v), "count": len(v)} for d, v in sorted(by_day.items())]}


@router.get("/results")
def results(role: str = Depends(get_current_role), tenant_id: str = Depends(get_current_tenant)) -> Dict[str, Any]:
    _require("telemetry:read", role)
    rows = [r for r in _read() if r.get("tenant_id") == tenant_id]
    return {
        "items": sorted(rows, key=lambda r: r["measured_at"], reverse=True),
        "can_edit": not rbac_enforced() or role_has_permission(role, "backends:manage"),
    }


@router.post("/results")
def add_results(
    body: ResultsIn,
    db: Session = Depends(get_db),
    role: str = Depends(get_current_role),
    username: str = Depends(get_current_username),
    tenant_id: str = Depends(get_current_tenant),
) -> Dict[str, Any]:
    _require("backends:manage", role)
    known = {row[0] for row in db.query(BackendModel.backend_id)}
    for i, item in enumerate(body.items, 1):
        if item.backend_id not in known:
            raise HTTPException(status_code=400, detail=f"Row {i}: unknown backend {item.backend_id}.")
        if item.kind == "qec" and (item.distance is None or not 0 <= item.value <= 1):
            raise HTTPException(status_code=400, detail=f"Row {i}: error correction needs a code distance and a rate from 0 to 1.")
    now = datetime.now(timezone.utc).isoformat()
    added = [{**item.model_dump(mode="json"), "id": uuid.uuid4().hex, "tenant_id": tenant_id,
              "added_by": username, "added_at": now} for item in body.items]
    with _LOCK:
        rows = _read()
        if len(rows) + len(added) > _MAX_ROWS:
            raise HTTPException(status_code=409, detail=f"Result store is full ({_MAX_ROWS}). Delete old results first.")
        _write(rows + added)
    return {"added": len(added)}


@router.delete("/results/{result_id}")
def delete_result(result_id: str, role: str = Depends(get_current_role), tenant_id: str = Depends(get_current_tenant)) -> Dict[str, Any]:
    _require("backends:manage", role)
    with _LOCK:
        rows = _read()
        kept = [r for r in rows if not (r.get("id") == result_id and r.get("tenant_id") == tenant_id)]
        if len(kept) == len(rows):
            raise HTTPException(status_code=404, detail="Result not found.")
        _write(kept)
    return {"deleted": result_id}
