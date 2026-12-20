"""Read-only QPU resource inventory for HPC / scheduler integration.

One row per visible QPU with what a scheduler needs to know: is it up, how busy is it, how fresh is its
calibration. Q-TeleScope observes only: it never reserves, queues or submits work on any QPU.
"""
from __future__ import annotations

import datetime as dt
from typing import Any, Dict, List

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.queues import _latest_telemetry_map
from app.core.config import settings
from app.core.database import get_db
from app.core.rbac import require_operator
from app.models.entities import BackendModel, CalibrationSnapshotModel

router = APIRouter(prefix="/resources", tags=["Fleet"])


def _iso(value: dt.datetime | None) -> str | None:
    return value.isoformat() if value else None


def drain_reasons(status: str | None, calibration_age_hours: float | None) -> List[str]:
    """Why a scheduler should stop placing new work on this QPU. Unknown calibration is not a reason."""
    reasons: List[str] = []
    if status != "ONLINE":
        reasons.append(f"Registry status is {status or 'unknown'}.")
    limit = settings.CALIBRATION_STALE_HOURS
    if calibration_age_hours is not None and calibration_age_hours > limit:
        reasons.append(f"Calibration is {calibration_age_hours:.1f} h old (limit {limit:g} h).")
    return reasons


def build_qpu_resources(db: Session) -> List[Dict[str, Any]]:
    tel = _latest_telemetry_map(db)
    cal_rows = (
        db.query(CalibrationSnapshotModel.backend_id, func.max(CalibrationSnapshotModel.calibration_timestamp))
        .group_by(CalibrationSnapshotModel.backend_id)
        .all()
    )
    last_cal = {backend_id: ts for backend_id, ts in cal_rows}
    now = dt.datetime.now(dt.timezone.utc).replace(tzinfo=None)
    out: List[Dict[str, Any]] = []
    for b in db.query(BackendModel).filter(BackendModel.is_hidden.is_(False)).order_by(BackendModel.backend_id):
        t = tel.get(b.backend_id)
        cal_ts = last_cal.get(b.backend_id)
        cal_age = round((now - cal_ts).total_seconds() / 3600, 2) if cal_ts else None
        reasons = drain_reasons(b.operational_status, cal_age)
        out.append(
            {
                "backend_id": b.backend_id,
                "name": b.backend_name,
                "provider_id": b.provider_id,
                "kind": b.backend_type,
                "modality": b.qpu_modality,
                "qubit_count": b.qubit_count,
                "status": b.operational_status,
                "available": b.operational_status == "ONLINE",
                "status_message": b.status_message,
                "pending_jobs": t.pending_jobs if t else None,
                "estimated_wait_seconds": t.estimated_wait_time if t else None,
                "telemetry_at": _iso(t.timestamp) if t else None,
                "calibration_at": _iso(cal_ts),
                "calibration_age_hours": cal_age,
                "drain_recommended": bool(reasons),
                "drain_reasons": reasons,
            }
        )
    return out


@router.get("/qpus")
def list_qpu_resources(db: Session = Depends(get_db), _: str = Depends(require_operator)):
    """`available` means the registry reports the QPU ONLINE. Null fields mean the provider did not report them.

    `drain_recommended` is advice for a scheduler (QPU not ONLINE, or calibration older than CALIBRATION_STALE_HOURS).
    Q-TeleScope never drains or reserves anything itself.
    """
    return {
        "as_of": dt.datetime.now(dt.timezone.utc).isoformat(),
        "observe_only": True,
        "qpus": build_qpu_resources(db),
    }
