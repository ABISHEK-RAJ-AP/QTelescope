"""Fleet + evidence share mock-catalog visibility rules (C-15 / C-19)."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
import app.models.entities as entities  # noqa: F401
from app.core.provenance import MOCK_BACKEND_IDS
from app.evidence.snapshot_builder import build_evidence_payload
from app.main import app
from app.models.entities import BackendModel, ProviderModel
from app.services.fleet_visibility import fleet_backends_query


@pytest.fixture(autouse=True)
def _db_tables():
    from app.core.cache import invalidate_operational_cache

    invalidate_operational_cache()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    invalidate_operational_cache()


def _seed_mock_and_live():
    db = SessionLocal()
    try:
        db.add(
            ProviderModel(
                provider_id="rigetti_quantum",
                provider_name="Rigetti",
                provider_type="rigetti",
            )
        )
        db.add(
            BackendModel(
                backend_id="rigetti_cepheus_1_108q",
                backend_name="Cepheus",
                provider_id="rigetti_quantum",
                backend_type="hardware",
                qubit_count=108,
                operational_status="ONLINE",
            )
        )
        mock_id = next(iter(MOCK_BACKEND_IDS))
        db.add(
            BackendModel(
                backend_id=mock_id,
                backend_name="Mock",
                provider_id="ibm_quantum",
                backend_type="simulator",
                qubit_count=2,
                operational_status="ONLINE",
            )
        )
        db.commit()
    finally:
        db.close()


def test_live_mode_fleet_excludes_mock_catalog(monkeypatch):
    _seed_mock_and_live()
    monkeypatch.setattr(type(settings), "ENABLE_MOCK_DATA", property(lambda self: False))
    db = SessionLocal()
    try:
        ids = {b.backend_id for b in fleet_backends_query(db).all()}
    finally:
        db.close()
    assert "rigetti_cepheus_1_108q" in ids
    assert ids.isdisjoint(MOCK_BACKEND_IDS)


def test_evidence_payload_uses_fleet_visibility(monkeypatch):
    _seed_mock_and_live()
    monkeypatch.setattr(type(settings), "ENABLE_MOCK_DATA", property(lambda self: False))
    db = SessionLocal()
    try:
        payload = build_evidence_payload(db)
    finally:
        db.close()
    bids = {b["backend_id"] for b in payload["backends"]}
    assert "rigetti_cepheus_1_108q" in bids
    assert bids.isdisjoint(MOCK_BACKEND_IDS)
    assert payload["provenance"]["demo_catalog_excluded"] is True


def test_backends_api_respects_live_mode(monkeypatch):
    _seed_mock_and_live()
    monkeypatch.setenv("ENFORCE_RBAC", "false")
    monkeypatch.setattr(type(settings), "ENABLE_MOCK_DATA", property(lambda self: False))
    client = TestClient(app)
    bids = {b["backend_id"] for b in client.get(f"{settings.API_V1_STR}/backends").json()}
    assert "rigetti_cepheus_1_108q" in bids
    assert bids.isdisjoint(MOCK_BACKEND_IDS)


def test_hidden_backend_excluded_from_fleet_and_evidence(monkeypatch):
    _seed_mock_and_live()
    monkeypatch.setattr(type(settings), "ENABLE_MOCK_DATA", property(lambda self: False))
    db = SessionLocal()
    try:
        row = (
            db.query(BackendModel)
            .filter(BackendModel.backend_id == "rigetti_cepheus_1_108q")
            .first()
        )
        row.is_hidden = True
        db.commit()
    finally:
        db.close()
    db = SessionLocal()
    try:
        ids = {b.backend_id for b in fleet_backends_query(db).all()}
        payload = build_evidence_payload(db)
    finally:
        db.close()
    assert "rigetti_cepheus_1_108q" not in ids
    bids = {b["backend_id"] for b in payload["backends"]}
    assert "rigetti_cepheus_1_108q" not in bids


def test_admin_visibility_patch_hides_backend(monkeypatch):
    _seed_mock_and_live()
    monkeypatch.setenv("ENFORCE_RBAC", "true")
    monkeypatch.setattr(type(settings), "ENABLE_MOCK_DATA", property(lambda self: False))
    client = TestClient(app)
    admin = {"X-User-Role": "Admin", "X-User-Name": "admin", "X-QRE-Dev-Ack": "1"}
    p = settings.API_V1_STR
    r = client.patch(
        f"{p}/admin/backends/rigetti_cepheus_1_108q/visibility",
        json={"is_hidden": True},
        headers=admin,
    )
    assert r.status_code == 200
    assert r.json()["is_hidden"] is True
    bids = {b["backend_id"] for b in client.get(f"{p}/backends").json()}
    assert "rigetti_cepheus_1_108q" not in bids
    assert client.get(f"{p}/backends/rigetti_cepheus_1_108q").status_code == 404
    from app.core.cache import invalidate_operational_cache

    invalidate_operational_cache()
    queues = {q["backend_id"] for q in client.get(f"{p}/queues").json()}
    assert "rigetti_cepheus_1_108q" not in queues