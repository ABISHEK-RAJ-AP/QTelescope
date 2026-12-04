import datetime

from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.alerts import _build_alerts_summary
from app.api.queues import _latest_telemetry_map
from app.core.database import get_db
from app.models.entities import BackendModel, JobRecordModel
from app.schemas.schemas import FleetSummaryResponse

router = APIRouter(prefix="/fleet", tags=["Fleet"])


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
