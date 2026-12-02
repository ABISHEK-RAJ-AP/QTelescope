"""Fleet DB hygiene: orphan alerts, non-provider purge (demo prep)."""
from __future__ import annotations

import datetime

from sqlalchemy.orm import Session

from app.models.entities import AlertModel, BackendModel
from app.services.alert_dedupe import dedupe_open_alerts
from app.services.backend_purge import purge_backend
from app.services.incident_service import backend_id_from_alert


def _utcnow() -> datetime.datetime:
    return datetime.datetime.now(datetime.timezone.utc)


def resolve_orphan_backend_alerts(db: Session) -> int:
    """Resolve ACTIVE/ACK alerts whose backend_id is not in the registry."""
    valid = {r[0] for r in db.query(BackendModel.backend_id).all()}
    n = 0
    now = _utcnow()
    for a in db.query(AlertModel).filter(AlertModel.status.in_(["ACTIVE", "ACKNOWLEDGED"])).all():
        bid = backend_id_from_alert(a)
        if bid and bid not in valid:
            a.status = "RESOLVED"
            a.resolved_at = now
            n += 1
    return n


def purge_backends_not_in_providers(db: Session, provider_ids: set[str]) -> list[str]:
    removed: list[str] = []
    for row in list(db.query(BackendModel).all()):
        if row.provider_id not in provider_ids:
            purge_backend(db, row.backend_id)
            removed.append(row.backend_id)
    return removed


def purge_backend_ids(db: Session, backend_ids: set[str]) -> list[str]:
    removed: list[str] = []
    for bid in sorted(backend_ids):
        if db.query(BackendModel).filter(BackendModel.backend_id == bid).first():
            purge_backend(db, bid)
            removed.append(bid)
    return removed


def dedupe_open_alerts_db(db: Session) -> int:
    return dedupe_open_alerts(db)