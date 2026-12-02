"""Rigetti 108Q credible demo: env profile + fleet DB prep."""
from __future__ import annotations

from typing import Any

from sqlalchemy.orm import Session

from app.core.provenance import MOCK_BACKEND_IDS
from app.models.entities import BackendModel
from app.discovery.hardware_discovery import HardwareDiscoveryEngine
from app.services.fleet_hygiene import (
    dedupe_open_alerts_db,
    purge_backend_ids,
    purge_backends_not_in_providers,
    resolve_orphan_backend_alerts,
)


def apply_rigetti_credible_fleet(db: Session) -> dict[str, Any]:
    """
    Keep only rigetti_quantum backends (post-discovery), drop mock catalog rows,
    resolve orphan alerts, dedupe open alerts, run one discovery cycle.
    Caller must set hybrid/live env before this (ENABLE_MOCK_DATA=false, DEMO_LIVE=rigetti).
    """
    removed_mock = purge_backend_ids(db, set(MOCK_BACKEND_IDS))
    removed_other = purge_backends_not_in_providers(db, {"rigetti_quantum"})
    removed = sorted(set(removed_mock) | set(removed_other))
    orphans = resolve_orphan_backend_alerts(db)
    deduped = dedupe_open_alerts_db(db)
    db.commit()

    discovery = HardwareDiscoveryEngine.run_auto_discovery(db)
    db.commit()
    backends = [r[0] for r in db.query(BackendModel.backend_id).all()]

    return {
        "purged_backend_ids": removed,
        "orphan_alerts_resolved": orphans,
        "alerts_deduped": deduped,
        "backends": backends,
        "discovery": discovery,
    }