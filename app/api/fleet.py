import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.alerts import _build_alerts_summary
from app.analytics.service_levels import availability_figures, daily_outcomes, job_figures
from app.api.queues import _latest_telemetry_map
from app.core.timeutil import utcnow
from app.core.database import get_db
from app.models.entities import BackendModel, BackendTelemetryModel, JobRecordModel, ConnectivityEdgeModel
from app.services.fleet_visibility import visible_backend
from app.services.health_vector_builder import cached_health_vector
from app.services.placement_advisor import _eligible_qubits, _largest_group
from app.schemas.schemas import FleetSummaryResponse

router = APIRouter(prefix="/fleet", tags=["Fleet"])


@router.get("/service-levels")
def get_service_levels(days: int = Query(7, ge=1, le=90), db: Session = Depends(get_db)):
    """Usable qubits, availability and job outcomes per backend."""
    now = utcnow().replace(tzinfo=None)
    start = now - datetime.timedelta(days=days)
    edges: dict = {}
    for e in db.query(ConnectivityEdgeModel):
        edges.setdefault(e.backend_id, []).append({"source_qubit": e.source_qubit, "target_qubit": e.target_qubit})
    jobs = db.query(JobRecordModel).filter(JobRecordModel.submitted_at >= start).all()
    rows, shown = [], []
    for hv in cached_health_vector(db).get("backends") or []:
        bid = hv["backend_id"]
        if not visible_backend(db, bid):
            continue
        qubits = hv.get("qubits") or []
        scored = [q for q in qubits if q.get("state") != "UNKNOWN"]
        healthy = [q["qubit_index"] for q in _eligible_qubits(scored) if q.get("state") == "GREEN"]
        samples = (
            db.query(BackendTelemetryModel.timestamp, BackendTelemetryModel.operational)
            .filter(BackendTelemetryModel.backend_id == bid, BackendTelemetryModel.timestamp >= start)
            .all()
        )
        mine = [j for j in jobs if j.backend_id == bid]
        shown.extend(mine)
        rows.append({
            "backend_id": bid,
            "backend_name": hv.get("backend_name") or bid,
            "healthy_qubits": len(healthy) if scored else None,
            "scored_qubits": len(scored),
            "largest_group": _largest_group(healthy, edges.get(bid, [])) if scored else None,
            **availability_figures([(s.timestamp, s.operational) for s in samples if s.operational is not None], start, now),
            **job_figures(mine),
        })
    return {"days": days, "backends": rows, "daily": daily_outcomes(shown, days, now)}


@router.get("/summary", response_model=FleetSummaryResponse)
def get_fleet_summary(db: Session = Depends(get_db)):
    """Single contract for dashboard/inventory KPIs (see docs/audit/METRIC_CONTRACTS.md)."""
    from app.core.cache import cache_key, default_ttl, get_or_set_json

    ttl = default_ttl("fleet_summary", 25)
    key = cache_key("fleet", "summary")

    def build() -> dict:
        return _build_fleet_summary(db).model_dump(mode="json")

    payload = get_or_set_json(key, ttl, build)
    return FleetSummaryResponse(**payload)


def _build_fleet_summary(db: Session) -> FleetSummaryResponse:
    total_b = int(db.query(func.count(BackendModel.backend_id)).scalar() or 0)
    online_b = int(
        db.query(func.count(BackendModel.backend_id))
        .filter(BackendModel.operational_status == "ONLINE")
        .scalar()
        or 0
    )
    alert_sum = _build_alerts_summary(db)
    tel_map = _latest_telemetry_map(db)
    known_pending = [int(r.pending_jobs) for r in tel_map.values() if r.pending_jobs is not None]
    pending_telemetry = sum(known_pending) if known_pending else None
    queued = int(
        db.query(func.count())
        .filter(JobRecordModel.status == "QUEUED")
        .scalar()
        or 0
    )
    return FleetSummaryResponse(
        as_of=datetime.datetime.now(datetime.timezone.utc),
        total_backends=total_b,
        operational_backends=online_b,
        alerts_active=alert_sum.active,
        alerts_critical=alert_sum.critical,
        alerts_warning=alert_sum.warning,
        alerts_stored=alert_sum.stored,
        pending_jobs_telemetry=pending_telemetry,
        queued_jobs_execution=queued,
    )
