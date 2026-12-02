"""GET /alerts/summary list_scope contract (client slice vs DB totals)."""
from __future__ import annotations

import datetime

import pytest
from fastapi.testclient import TestClient

from app.api.alerts import ALERTS_LIST_MAX_LIMIT
from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
import app.models.entities as entities  # noqa: F401
from app.main import app
from app.models.entities import AlertModel

P = settings.API_V1_STR


@pytest.fixture(autouse=True)
def _db_tables():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield


def _seed_alerts(*, active: int, resolved: int) -> None:
    db = SessionLocal()
    try:
        now = datetime.datetime.now(datetime.timezone.utc)
        for i in range(active):
            db.add(
                AlertModel(
                    alert_id=f"alt_scope_active_{i}",
                    resource_type="BACKEND",
                    resource_id="ibm_brisbane",
                    alert_type="test",
                    severity="WARNING" if i else "CRITICAL",
                    message="scope test",
                    status="ACTIVE",
                    detected_at=now,
                )
            )
        for i in range(resolved):
            db.add(
                AlertModel(
                    alert_id=f"alt_scope_resolved_{i}",
                    resource_type="BACKEND",
                    resource_id="ibm_brisbane",
                    alert_type="test",
                    severity="WARNING",
                    message="scope test",
                    status="RESOLVED",
                    detected_at=now,
                )
            )
        db.commit()
    finally:
        db.close()


def test_alerts_summary_includes_list_scope():
    _seed_alerts(active=3, resolved=2)
    client = TestClient(app)
    body = client.get(f"{P}/alerts/summary").json()

    scope = body["list_scope"]
    assert scope["limit_default"] == ALERTS_LIST_MAX_LIMIT == 500
    assert scope["total_active"] == body["active"] == 3
    assert scope["total_in_db"] == body["stored"] == 5