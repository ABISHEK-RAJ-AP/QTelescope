import datetime
from collections import defaultdict
from statistics import fmean

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import func
from sqlalchemy.orm import Session
from typing import List, Optional
from app.core.database import get_db
from app.models.entities import CalibrationSnapshotModel, BackendModel, QubitTelemetryModel
from app.schemas.schemas import CalibrationSnapshotResponse

router = APIRouter(prefix="/calibration", tags=["Calibration"])

def _latest_qubit_telemetry_by_backend(db: Session) -> dict:
    rows = (
        db.query(
            QubitTelemetryModel.backend_id,
            func.max(QubitTelemetryModel.timestamp).label("max_ts"),
        )
        .group_by(QubitTelemetryModel.backend_id)
        .all()
    )
    return {r.backend_id: r.max_ts for r in rows if r.max_ts is not None}


def _telemetry_age_hours(ts, now) -> Optional[float]:
    if ts is None:
        return None
    if getattr(ts, "tzinfo", None) is None:
        ts = ts.replace(tzinfo=datetime.timezone.utc)
    now_utc = now if getattr(now, "tzinfo", None) else now.replace(tzinfo=datetime.timezone.utc)
    return max(0.0, (now_utc - ts.astimezone(datetime.timezone.utc)).total_seconds() / 3600.0)


def _all_latest_calibrations(db: Session) -> List[CalibrationSnapshotResponse]:
    latest = (
        db.query(
            CalibrationSnapshotModel.backend_id,
            func.max(CalibrationSnapshotModel.timestamp).label("max_ts"),
        )
        .group_by(CalibrationSnapshotModel.backend_id)
        .subquery()
    )
    rows = (
        db.query(CalibrationSnapshotModel)
        .join(
            latest,
            (CalibrationSnapshotModel.backend_id == latest.c.backend_id)
            & (CalibrationSnapshotModel.timestamp == latest.c.max_ts),
        )
        .all()
    )
    tel_map = _latest_qubit_telemetry_by_backend(db)
    now = datetime.datetime.now(datetime.timezone.utc)
    out: List[CalibrationSnapshotResponse] = []
    for r in rows:
        base = CalibrationSnapshotResponse.model_validate(r)
        tel_ts = tel_map.get(r.backend_id)
        payload = base.model_dump()
        payload["latest_qubit_telemetry_at"] = tel_ts
        payload["qubit_telemetry_age_hours"] = _telemetry_age_hours(tel_ts, now)
        out.append(CalibrationSnapshotResponse.model_validate(payload))
    return out


@router.get("", response_model=List[CalibrationSnapshotResponse])
def get_all_latest_calibrations(db: Session = Depends(get_db)):
    from app.core.cache import cache_key, default_ttl, get_or_set_json

    ttl = default_ttl("calibrations", 35)
    key = cache_key("calibration", "list")

    def build():
        rows = _all_latest_calibrations(db)
        return [CalibrationSnapshotResponse.model_validate(r).model_dump(mode="json") for r in rows]

    payload = get_or_set_json(key, ttl, build)
    return [CalibrationSnapshotResponse.model_validate(x) for x in payload]

@router.get("/{backend_id}", response_model=CalibrationSnapshotResponse)
def get_latest_backend_calibration(backend_id: str, db: Session = Depends(get_db)):
    snap = (
        db.query(CalibrationSnapshotModel)
        .filter(CalibrationSnapshotModel.backend_id == backend_id)
        .order_by(CalibrationSnapshotModel.timestamp.desc())
        .first()
    )
    if not snap:
        raise HTTPException(status_code=404, detail="Calibration record not found for backend")
    tel_map = _latest_qubit_telemetry_by_backend(db)
    now = datetime.datetime.now(datetime.timezone.utc)
    tel_ts = tel_map.get(backend_id)
    base = CalibrationSnapshotResponse.model_validate(snap)
    payload = base.model_dump()
    payload["latest_qubit_telemetry_at"] = tel_ts
    payload["qubit_telemetry_age_hours"] = _telemetry_age_hours(tel_ts, now)
    return CalibrationSnapshotResponse.model_validate(payload)

@router.get("/{backend_id}/history", response_model=List[CalibrationSnapshotResponse])
def get_calibration_history(backend_id: str, limit: int = Query(30, ge=1, le=200), db: Session = Depends(get_db)):
    snaps = (
        db.query(CalibrationSnapshotModel)
        .filter(CalibrationSnapshotModel.backend_id == backend_id)
        .order_by(CalibrationSnapshotModel.timestamp.desc())
        .limit(limit)
        .all()
    )
    return snaps


@router.get("/{backend_id}/timeline")
def get_calibration_timeline(
    backend_id: str,
    limit: int = Query(40, ge=1, le=200),
    db: Session = Depends(get_db),
):
    """Calibration events plus bucketed mean T1 for drift context (from stored telemetry)."""
    backend = db.query(BackendModel).filter(BackendModel.backend_id == backend_id).first()
    if not backend:
        raise HTTPException(status_code=404, detail="Backend not found")

    cal_snaps = (
        db.query(CalibrationSnapshotModel)
        .filter(CalibrationSnapshotModel.backend_id == backend_id)
        .order_by(CalibrationSnapshotModel.calibration_timestamp.desc())
        .limit(limit)
        .all()
    )
    telem = (
        db.query(QubitTelemetryModel)
        .filter(QubitTelemetryModel.backend_id == backend_id)
        .order_by(QubitTelemetryModel.timestamp.desc())
        .limit(800)
        .all()
    )
    buckets: dict = defaultdict(list)
    for row in telem:
        if row.t1 is None or not row.timestamp:
            continue
        key = row.timestamp.replace(second=0, microsecond=0).isoformat()
        buckets[key].append(row.t1)

    t1_series = [
        {"observed_at": ts, "t1_mean_us": round(fmean(vals), 3), "sample_count": len(vals)}
        for ts, vals in sorted(buckets.items())
    ][-limit:]

    events = [
        {
            "calibration_timestamp": s.calibration_timestamp.isoformat() if s.calibration_timestamp else None,
            "recorded_at": s.timestamp.isoformat() if s.timestamp else None,
            "freshness_status": s.freshness_status,
            "calibration_identifier": s.calibration_identifier,
            "calibration_age_hours": s.calibration_age,
        }
        for s in reversed(cal_snaps)
    ]

    return {
        "backend_id": backend_id,
        "backend_name": backend.backend_name,
        "calibration_events": events,
        "t1_mean_series": t1_series,
        "note": "Vertical calibration markers align to vendor calibration_timestamp; T1 series from collected qubit telemetry.",
    }


@router.get("/{backend_id}/diff")
def get_calibration_diff(
    backend_id: str,
    top_n: int = Query(12, ge=1, le=50),
    db: Session = Depends(get_db),
):
    backend = db.query(BackendModel).filter(BackendModel.backend_id == backend_id).first()
    if not backend:
        raise HTTPException(status_code=404, detail="Backend not found")
    from app.analytics.calibration_diff import build_calibration_diff

    return build_calibration_diff(db, backend_id, top_n=top_n)
