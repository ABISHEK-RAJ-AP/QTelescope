"""API surface gated when QTELESCOPE_MONITORING_ONLY is on (Bengaluru C-17/C-18)."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.delenv("QTELESCOPE_MONITORING_ONLY", raising=False)
    monkeypatch.setenv("REQUIRE_API_AUTH", "false")
    monkeypatch.setenv("ENFORCE_RBAC", "false")
    yield TestClient(app)


def test_dispatch_blocked_in_monitoring_only(client):
    p = settings.API_V1_STR
    r = client.post(
        f"{p}/workloads/wl-test/dispatch-attempts",
        json={
            "idempotency_key": "k1",
            "execution_class": "simulated",
            "backend_id": "rigetti_cepheus_1_108q",
        },
    )
    assert r.status_code == 403
    assert "QTELESCOPE_MONITORING_ONLY" in str(r.json())


def test_authorize_dispatch_blocked(client):
    p = settings.API_V1_STR
    r = client.post(
        f"{p}/workloads/wl-test/authorize-dispatch",
        json={"execution_class": "simulated", "backend_id": "rigetti_cepheus_1_108q"},
    )
    assert r.status_code == 403


def test_compile_route_not_mounted_in_monitoring_only(monkeypatch):
    """Bengaluru case 41 — development router omitted when monitoring-only (prod import)."""
    import importlib

    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.delenv("QTELESCOPE_MONITORING_ONLY", raising=False)
    monkeypatch.setenv("REQUIRE_API_AUTH", "false")
    from app import main as main_mod

    importlib.reload(main_mod)
    client = TestClient(main_mod.app)
    p = settings.API_V1_STR
    r = client.post(
        f"{p}/circuits/case41-nonexistent/compile",
        json={"project_id": "p", "transpile_config": {}},
    )
    assert r.status_code == 404