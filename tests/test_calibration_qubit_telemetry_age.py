"""GET /calibration exposes qubit telemetry age alongside calibration freshness (DI-06)."""
from __future__ import annotations

import datetime

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
import app.models.entities as entities  # noqa: F401
from app.main import app
from app.models.entities import (
    BackendModel,
    CalibrationSnapshotModel,
    ProviderModel,
    QubitTelemetryModel,
    utcnow,
)

P = settings.API_V1_STR
BACKEND = "test_cal_tel_backend"


@pytest.fixture(autouse=True)
def _db_tables():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


def _seed(*, tel_hours_ago: float) -> None:
    db = SessionLocal()
    try:
        now = datetime.datetime.now(datetime.timezone.utc)
        tel_ts = now - datetime.timedelta(hours=tel_hours_ago)
        db.add(
            ProviderModel(
                provider_id="p_cal_tel",
                provider_name="Test",
                provider_type="simulated",
            )
        )
        db.add(
            BackendModel(
                backend_id=BACKEND,
                backend_name="Test",
                provider_id="p_cal_tel",
                backend_type="qpu",
                qubit_count=2,
                operational_status="active",
            )
        )
        db.add(
            CalibrationSnapshotModel(
                backend_id=BACKEND,
                timestamp=utcnow(),
                calibration_timestamp=now - datetime.timedelta(hours=1),
                calibration_identifier="cal-1",
                calibration_age=1.0,
                freshness_status="Fresh",
            )
        )
        db.add(
            QubitTelemetryModel(
                backend_id=BACKEND,
                timestamp=tel_ts,
                qubit_index=0,
                t1=100.0,
                t2=80.0,
            )
        )
        db.commit()
    finally:
        db.close()


def test_calibration_list_includes_qubit_telemetry_age():
    _seed(tel_hours_ago=18.0)
    client = TestClient(app)
    r = client.get(f"{P}/calibration")
    assert r.status_code == 200
    rows = [x for x in r.json() if x["backend_id"] == BACKEND]
    assert len(rows) == 1
    row = rows[0]
    assert row["freshness_status"] == "Fresh"
    assert row["qubit_telemetry_age_hours"] is not None
    assert 17.0 <= row["qubit_telemetry_age_hours"] <= 19.0
    assert row["latest_qubit_telemetry_at"] is not None


def test_calibration_backend_detail_includes_qubit_telemetry_age():
    _seed(tel_hours_ago=6.0)
    client = TestClient(app)
    r = client.get(f"{P}/calibration/{BACKEND}")
    assert r.status_code == 200
    body = r.json()
    assert body["qubit_telemetry_age_hours"] is not None
    assert 5.0 <= body["qubit_telemetry_age_hours"] <= 7.0