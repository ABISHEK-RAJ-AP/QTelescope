"""Single place for which backends appear in fleet list + evidence exports."""
from __future__ import annotations

from typing import FrozenSet, List

from sqlalchemy.orm import Query, Session

from app.core.config import settings
from app.core.provenance import MOCK_BACKEND_IDS
from app.models.entities import BackendModel

KNOWN_PROVIDER_IDS = frozenset(
    {"ibm_quantum", "rigetti_quantum", "ionq_quantum", "cdac_quantum", "custom_integration"}
)


def fleet_backends_query(db: Session, *, include_hidden: bool = False) -> Query:
    """Query for operator fleet surfaces (GET /backends, caches, evidence scope)."""
    q = db.query(BackendModel).filter(BackendModel.provider_id.in_(KNOWN_PROVIDER_IDS))
    if not include_hidden:
        q = q.filter(BackendModel.is_hidden.is_(False))
    if settings.ENABLE_MOCK_DATA:
        hardware_ids = {
            row[0]
            for row in db.query(BackendModel.backend_id)
            .filter(
                BackendModel.provider_id.in_(KNOWN_PROVIDER_IDS),
                BackendModel.backend_type != "simulator",
            )
            .all()
        }
        allowed = set(MOCK_BACKEND_IDS) | hardware_ids
        return q.filter(BackendModel.backend_id.in_(allowed))
    return q.filter(~BackendModel.backend_id.in_(MOCK_BACKEND_IDS))


def visible_backend_rows(db: Session, *, backend_id: str | None = None) -> List[BackendModel]:
    q = fleet_backends_query(db)
    if backend_id:
        q = q.filter(BackendModel.backend_id == backend_id)
    return q.all()


def visible_backend(
    db: Session, backend_id: str, *, include_hidden: bool = False
) -> BackendModel | None:
    q = fleet_backends_query(db, include_hidden=include_hidden)
    return q.filter(BackendModel.backend_id == backend_id).first()