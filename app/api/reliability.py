import datetime as dt

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.analytics.reliability import compute_availability, compute_calibration_cadence
from app.core.database import get_db
from app.core.timeutil import utcnow
from app.models.entities import BackendModel, BackendTelemetryModel, CalibrationSnapshotModel
from app.providers.registry import adapter_for_provider
from app.services.fleet_visibility import visible_backend

router = APIRouter(prefix="/backends", tags=["Reliability"])


def _require_backend(db: Session, backend_id: str) -> None:
    if not visible_backend(db, backend_id):
        raise HTTPException(status_code=404, detail="Backend not found")


@router.get("/{backend_id}/availability")
def backend_availability(
    backend_id: str,
    days: int = Query(7, ge=1, le=90),
    db: Session = Depends(get_db),
):
    """Uptime, outages, MTTR and MTBF from stored operational samples. Gaps in data count as unknown, not up."""
    _require_backend(db, backend_id)
    end = utcnow()
    start = end - dt.timedelta(days=days)
    naive_start = start.replace(tzinfo=None)
    rows = (
        db.query(BackendTelemetryModel.timestamp, BackendTelemetryModel.operational)
        .filter(BackendTelemetryModel.backend_id == backend_id, BackendTelemetryModel.timestamp >= naive_start)
        .order_by(BackendTelemetryModel.timestamp.asc())
        .all()
    )
    samples = [(r.timestamp, r.operational) for r in rows if r.timestamp is not None and r.operational is not None]
    return {"backend_id": backend_id, "days": days, **compute_availability(samples, start, end)}


@router.get("/{backend_id}/calibration-cadence")
def backend_calibration_cadence(
    backend_id: str,
    days: int = Query(30, ge=2, le=365),
    db: Session = Depends(get_db),
):
    """How often the provider recalibrates this backend, when the next one is due, and whether it is late."""
    _require_backend(db, backend_id)
    now = utcnow()
    cutoff = (now - dt.timedelta(days=days)).replace(tzinfo=None)
    rows = (
        db.query(CalibrationSnapshotModel.calibration_timestamp)
        .filter(CalibrationSnapshotModel.backend_id == backend_id, CalibrationSnapshotModel.calibration_timestamp >= cutoff)
        .all()
    )
    return {
        "backend_id": backend_id,
        "days": days,
        **compute_calibration_cadence([r.calibration_timestamp for r in rows if r.calibration_timestamp], now),
    }


@router.get("/{backend_id}/reservations")
def backend_reservations(backend_id: str, db: Session = Depends(get_db)):
    """Booked windows read live from a site or custom scheduler API."""
    _require_backend(db, backend_id)
    row = db.get(BackendModel, backend_id)
    adapter, _ = adapter_for_provider(row.provider_id) if row else (None, "")
    read = getattr(adapter, "get_reservations", None)
    return {"backend_id": backend_id, "reservations": read(backend_id) if read else []}
