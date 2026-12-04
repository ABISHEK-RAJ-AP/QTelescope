"""API contract: unknown queue depth is null in JSON, not zero (C-15)."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
import app.models.entities as entities  # noqa: F401
from app.main import app
from app.models.entities import (
    BackendModel,
    BackendTelemetryModel,
    ProviderModel,
    utcnow,
)

P = settings.API_V1_STR
B_NULL = "test_queue_null_backend"
B_KNOWN = "test_queue_known_backend"


@pytest.fixture(autouse=True)
def _db_tables():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


def _seed() -> None:
    db = SessionLocal()
    try:
        db.add(
            ProviderModel(
                provider_id="rigetti_quantum",
                provider_name="Rigetti",
                provider_type="rigetti",
            )
        )
        for bid, name in ((B_NULL, "Cepheus null queue"), (B_KNOWN, "Cepheus known queue")):
            db.add(
                BackendModel(
                    backend_id=bid,
                    backend_name=name,
                    provider_id="rigetti_quantum",
                    backend_type="hardware",
                    qubit_count=2,
                    operational_status="ONLINE",
                )
            )
        db.add(
            BackendTelemetryModel(
                backend_id=B_NULL,
                timestamp=utcnow(),
                operational=True,
                pending_jobs=None,
                estimated_wait_time=None,
                telemetry_source="live:rigetti_quantum",
                data_quality="VALID",
            )
        )
        db.add(
            BackendTelemetryModel(
                backend_id=B_KNOWN,
                timestamp=utcnow(),
                operational=True,
                pending_jobs=7,
                estimated_wait_time=12.5,
                telemetry_source="live:rigetti_quantum",
                data_quality="VALID",
            )
        )
        db.commit()
    finally:
        db.close()


def test_backend_status_pending_jobs_null_not_zero():
    _seed()
    client = TestClient(app)
    r = client.get(f"{P}/backends/{B_NULL}/status")
    assert r.status_code == 200
    body = r.json()
    assert body["pending_jobs"] is None
    assert body["estimated_wait_time"] is None


def test_backends_list_unknown_queue_null():
    _seed()
    client = TestClient(app)
    rows = {b["backend_id"]: b for b in client.get(f"{P}/backends/status-all").json()}
    assert rows[B_NULL]["pending_jobs"] is None
    assert rows[B_KNOWN]["pending_jobs"] == 7


def test_fleet_summary_sums_only_known_queue_depth():
    _seed()
    from app.api.fleet import _build_fleet_summary

    db = SessionLocal()
    try:
        summary = _build_fleet_summary(db)
    finally:
        db.close()
    assert summary.pending_jobs_telemetry == 7