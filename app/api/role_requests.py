"""Ask for a different role; a user who may assign roles decides."""
from __future__ import annotations

import json
import threading
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app.api.users import RolePatch, assign_role
from app.core.org_user_admin import assert_can_view_user
from app.core.permissions import ROLE_LABELS, role_has_permission
from app.core.rbac import get_current_role, get_current_username
from app.core.user_store import load_all_users

router = APIRouter(prefix="/access", tags=["Access"])

# Administrator roles are granted by an administrator, never requested.
REQUESTABLE = ("Viewer", "ResearchAnalyst", "OpsEngineer", "IncidentCommander", "QuantumOpsAdmin", "Auditor")
_STORE = Path(__file__).resolve().parents[2] / "data" / "role_requests.json"
_LOCK = threading.Lock()


class RoleRequestIn(BaseModel):
    role: str = Field(min_length=2, max_length=40)
    reason: str = Field(min_length=10, max_length=500)


class Decision(BaseModel):
    approve: bool
    comment: str = Field(default="", max_length=500)


def _read() -> List[Dict[str, Any]]:
    try:
        return json.loads(_STORE.read_text(encoding="utf-8"))
    except (FileNotFoundError, ValueError):
        return []


def _write(rows: List[Dict[str, Any]]) -> None:
    _STORE.parent.mkdir(parents=True, exist_ok=True)
    tmp = _STORE.with_suffix(".tmp")
    tmp.write_text(json.dumps(rows[-2000:], indent=2), encoding="utf-8")
    tmp.replace(_STORE)


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


def _may_see(actor: str, role: str, target: str) -> bool:
    try:
        assert_can_view_user(actor_username=actor, actor_role=role, target_username=target, users=load_all_users())
    except HTTPException:
        return False
    return True


@router.get("/role-requests")
def list_requests(username: str = Depends(get_current_username), role: str = Depends(get_current_role)) -> Dict[str, Any]:
    rows = list(reversed(_read()))
    can_decide = role_has_permission(role, "roles:assign")
    return {
        "mine": [r for r in rows if r["username"] == username],
        "queue": [r for r in rows if r["state"] == "pending" and r["username"] != username and _may_see(username, role, r["username"])] if can_decide else [],
        "can_decide": can_decide,
        "requestable": [{"id": r, "label": ROLE_LABELS.get(r, r)} for r in REQUESTABLE],
    }


@router.post("/role-requests")
def create_request(body: RoleRequestIn, username: str = Depends(get_current_username), role: str = Depends(get_current_role)) -> Dict[str, Any]:
    if body.role not in REQUESTABLE:
        raise HTTPException(status_code=400, detail="That role cannot be requested. Ask an administrator.")
    if body.role == role:
        raise HTTPException(status_code=400, detail="You already have that role.")
    with _LOCK:
        rows = _read()
        if any(r["username"] == username and r["state"] == "pending" for r in rows):
            raise HTTPException(status_code=409, detail="You already have a request waiting.")
        row = {"id": uuid.uuid4().hex, "username": username, "from_role": role, "role": body.role,
               "reason": body.reason.strip(), "state": "pending", "created_at": _now()}
        _write(rows + [row])
    return row


@router.post("/role-requests/{request_id}/decision")
def decide(request_id: str, body: Decision, username: str = Depends(get_current_username), role: str = Depends(get_current_role)) -> Dict[str, Any]:
    if not role_has_permission(role, "roles:assign"):
        raise HTTPException(status_code=403, detail="Permission denied: roles:assign")
    if not body.approve and not body.comment.strip():
        raise HTTPException(status_code=400, detail="Say why the request is refused.")
    with _LOCK:
        rows = _read()
        row = next((r for r in rows if r["id"] == request_id), None)
        if not row or not _may_see(username, role, row["username"]):
            raise HTTPException(status_code=404, detail="Request not found.")
        if row["username"] == username:
            raise HTTPException(status_code=403, detail="You cannot decide your own request.")
        if row["state"] != "pending":
            raise HTTPException(status_code=409, detail="Already decided.")
        if body.approve:
            # Reuses the directory's own guard rails and writes its audit entry.
            assign_role(row["username"], RolePatch(role=row["role"]), actor=username, role=role)
        row.update(state="approved" if body.approve else "refused", decided_by=username, decided_at=_now(), comment=body.comment.strip())
        _write(rows)
    return row
