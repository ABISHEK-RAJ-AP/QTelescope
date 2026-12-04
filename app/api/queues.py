from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import and_, func
from sqlalchemy.orm import Session
from typing import Dict, List, Optional
from statistics import fmean
from app.core.database import get_db
from app.models.entities import BackendTelemetryModel, BackendModel
from app.schemas.schemas import QueueStatusResponse, QueueHistoryPoint
from app.api.queue_util import resolve_estimated_wait
from app.services.fleet_visibility import fleet_backends_query, visible_backend

router = APIRouter(prefix="/queues", tags=["Queue Monitoring"])


def _queue_condition(pending: Optional[int]) -> str:
    if pending is None:
        return "UNKNOWN"
    if pending > 40:
        return "CONGESTED"
    if pending > 20:
        return "BUSY"
    if pending > 5:
        return "MODERATE"
    return "OPTIMAL"


def _latest_telemetry_map(db: Session) -> dict[str, BackendTelemetryModel]:
    subq = (
        db.query(
            BackendTelemetryModel.backend_id,
            func.max(BackendTelemetryModel.timestamp).label("max_ts"),
        )
        .group_by(BackendTelemetryModel.backend_id)
        .subquery()
    )
    rows = (
        db.query(BackendTelemetryModel)
        .join(
            subq,
            and_(
                BackendTelemetryModel.backend_id == subq.c.backend_id,
                BackendTelemetryModel.timestamp == subq.c.max_ts,
            ),
        )
        .all()
    )
    return {r.backend_id: r for r in rows}


@router.get("", response_model=List[QueueStatusResponse])
def get_all_queues(db: Session = Depends(get_db)):
    from app.core.cache import cache_key, default_ttl, get_or_set_json

    ttl = default_ttl("queues", 25)
    key = cache_key("queues", "list")
    payload = get_or_set_json(key, ttl, lambda: [r.model_dump(mode="json") for r in _build_all_queues(db)])
    return [QueueStatusResponse(**row) for row in payload]


def _build_all_queues(db: Session) -> List[QueueStatusResponse]:
    backends = fleet_backends_query(db).all()
    tel_map = _latest_telemetry_map(db)
    results = []
    for b in backends:
        latest = tel_map.get(b.backend_id)
        # No telemetry → unknown wait (not zero). Wait values come from stored
        # BackendTelemetry samples (often mock/simulated ingest) — not a live provider SLA.
        pending: Optional[int] = (
            int(latest.pending_jobs) if latest and latest.pending_jobs is not None else None
        )
        raw_wait = latest.estimated_wait_time if latest else None
        wait = resolve_estimated_wait(pending, raw_wait)
        results.append(
            QueueStatusResponse(
                backend_id=b.backend_id,
                backend_name=b.backend_name,
                pending_jobs=pending,
                estimated_wait_time=wait,
                queue_condition=_queue_condition(pending) if latest else "UNKNOWN",
                trend="STABLE" if latest else "UNKNOWN",
                operational_status=b.operational_status,
                provider_id=b.provider_id,
                qubit_count=b.qubit_count,
            )
        )
    return results


@router.get("/history/bulk")
def get_all_queue_history_bulk(
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
) -> Dict[str, List[dict]]:
    """Queue history for every backend in one request."""
    backends = fleet_backends_query(db).with_entities(BackendModel.backend_id).all()
    out: Dict[str, List[dict]] = {}
    for (bid,) in backends:
        records = (
            db.query(BackendTelemetryModel)
            .filter(BackendTelemetryModel.backend_id == bid)
            .order_by(BackendTelemetryModel.timestamp.desc())
            .limit(limit)
            .all()
        )
        out[bid] = [
            {
                "timestamp": r.timestamp,
                "pending_jobs": r.pending_jobs,
                "estimated_wait_time": resolve_estimated_wait(
                    int(r.pending_jobs) if r.pending_jobs is not None else None,
                    r.estimated_wait_time,
                ),
            }
            for r in reversed(records)
        ]
    return out

@router.get("/{backend_id}", response_model=QueueStatusResponse)
def get_backend_queue_status(backend_id: str, db: Session = Depends(get_db)):
    b = visible_backend(db, backend_id)
    if not b:
        raise HTTPException(status_code=404, detail="Backend not found")

    latest = (
        db.query(BackendTelemetryModel)
        .filter(BackendTelemetryModel.backend_id == backend_id)
        .order_by(BackendTelemetryModel.timestamp.desc())
        .first()
    )
    pending: Optional[int] = (
        int(latest.pending_jobs) if latest and latest.pending_jobs is not None else None
    )
    raw_wait = latest.estimated_wait_time if latest else None
    wait = resolve_estimated_wait(pending, raw_wait)
    return QueueStatusResponse(
        backend_id=b.backend_id,
        backend_name=b.backend_name,
        pending_jobs=pending,
        estimated_wait_time=wait,
        queue_condition=_queue_condition(pending) if latest else "UNKNOWN",
        trend="STABLE" if latest else "UNKNOWN",
        operational_status=b.operational_status,
        provider_id=b.provider_id,
        qubit_count=b.qubit_count,
    )

@router.get("/{backend_id}/history", response_model=List[QueueHistoryPoint])
def get_queue_history(backend_id: str, limit: int = Query(50, ge=1, le=500), db: Session = Depends(get_db)):
    if not visible_backend(db, backend_id):
        raise HTTPException(status_code=404, detail="Backend not found")
    records = (
        db.query(BackendTelemetryModel)
        .filter(BackendTelemetryModel.backend_id == backend_id)
        .order_by(BackendTelemetryModel.timestamp.desc())
        .limit(limit)
        .all()
    )
    return [
        QueueHistoryPoint(
            timestamp=r.timestamp,
            pending_jobs=r.pending_jobs,
            estimated_wait_time=resolve_estimated_wait(
                int(r.pending_jobs) if r.pending_jobs is not None else None,
                r.estimated_wait_time,
            ),
        )
        for r in reversed(records)
    ]


@router.get("/analytics/summary")
def get_queue_analytics_summary(db: Session = Depends(get_db)):
    """Pending and wait-time stats from stored backend telemetry (not vendor queue API depth)."""
    backends = fleet_backends_query(db).all()
    rows_out = []
    for b in backends:
        history = (
            db.query(BackendTelemetryModel)
            .filter(BackendTelemetryModel.backend_id == b.backend_id)
            .order_by(BackendTelemetryModel.timestamp.desc())
            .limit(120)
            .all()
        )
        waits = [h.estimated_wait_time for h in history if h.estimated_wait_time is not None]
        pending = [h.pending_jobs for h in history if h.pending_jobs is not None]
        latest = history[0] if history else None
        rows_out.append(
            {
                "backend_id": b.backend_id,
                "backend_name": b.backend_name,
                "samples": len(history),
                "pending_current": (
                    int(latest.pending_jobs) if latest and latest.pending_jobs is not None else None
                ),
                "wait_current_s": (
                    resolve_estimated_wait(
                        int(latest.pending_jobs) if latest.pending_jobs is not None else None,
                        latest.estimated_wait_time,
                    )
                    if latest
                    else None
                ),
                "pending_max": max(pending) if pending else None,
                "pending_mean": round(fmean(pending), 2) if pending else None,
                "wait_max_s": max(waits) if waits else None,
                "wait_mean_s": round(fmean(waits), 2) if waits else None,
                "telemetry_source_latest": latest.telemetry_source if latest else None,
            }
        )
    return {
        "backends": rows_out,
    }


@router.get("/analytics/submit-heatmap")
def get_queue_submit_heatmap(
    backend_id: Optional[str] = None,
    days: int = Query(14, ge=1, le=90),
    db: Session = Depends(get_db),
):
    from app.analytics.queue_heatmap import build_submit_heatmap

    if backend_id:
        if not visible_backend(db, backend_id):
            raise HTTPException(status_code=404, detail="Backend not found")
    return build_submit_heatmap(db, backend_id=backend_id, days=days)
