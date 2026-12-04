"""Evidence ZIP payload fleet scope + period classification (Bengaluru TC43)."""
from __future__ import annotations

import datetime
import json
import zipfile
from io import BytesIO

import pytest

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
import app.models.entities as entities  # noqa: F401
from app.evidence.snapshot_builder import build_evidence_payload, package_evidence_zip
from app.models.entities import (
    BackendModel,
    IncidentModel,
    ProviderModel,
)
from app.core.provenance import MOCK_BACKEND_IDS

_NOW = datetime.datetime.now(datetime.timezone.utc)


@pytest.fixture(autouse=True)
def _db_tables():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


def _seed():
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
            ProviderModel(
                provider_id="ibm_quantum",
                provider_name="IBM",
                provider_type="ibm",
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
        db.add(
            IncidentModel(
                incident_id="inc_hidden",
                title="Hidden backend incident",
                backend_id="rigetti_cepheus_1_108q",
                severity="WARNING",
                status="OPEN",
                first_detected_at=_NOW,
                last_detected_at=_NOW,
            )
        )
        db.add(
            IncidentModel(
                incident_id="inc_orphan",
                title="Orphan mock incident",
                backend_id=mock_id,
                severity="INFO",
                status="OPEN",
                first_detected_at=_NOW,
                last_detected_at=_NOW,
            )
        )
        db.commit()
    finally:
        db.close()


def test_evidence_zip_required_files_and_hashes(monkeypatch):
    _seed()
    monkeypatch.setattr(type(settings), "ENABLE_MOCK_DATA", property(lambda self: False))
    db = SessionLocal()
    try:
        payload = build_evidence_payload(db)
    finally:
        db.close()
    zip_bytes, manifest = package_evidence_zip("ev_tc43", payload)
    assert "backends.json" in manifest["files"]
    with zipfile.ZipFile(BytesIO(zip_bytes)) as zf:
        names = set(zf.namelist())
        assert "manifest.json" in names
        assert "data_quality.json" in names
        scope = json.loads(zf.read("scope.json"))
        assert scope["period_classification"] in (
            "complete",
            "partial",
            "stale",
            "unavailable",
        )


def test_hidden_backend_drops_fleet_incidents(monkeypatch):
    _seed()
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
        payload = build_evidence_payload(db)
    finally:
        db.close()
    ids = {b["backend_id"] for b in payload["backends"]}
    assert "rigetti_cepheus_1_108q" not in ids
    inc_ids = {i["incident_id"] for i in payload["incidents"]}
    assert "inc_hidden" not in inc_ids
    assert "inc_hidden" not in inc_ids
    assert "inc_orphan" not in inc_ids