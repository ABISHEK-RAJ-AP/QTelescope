"""Report exports require reports:export when ENFORCE_RBAC=true."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app

P = settings.API_V1_STR
DEV_HEADERS = {"X-User-Role": "Viewer", "X-QRE-Dev-Ack": "1"}
OP_HEADERS = {"X-User-Role": "Operator", "X-QRE-Dev-Ack": "1"}


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setenv("ENFORCE_RBAC", "true")
    return TestClient(app)


def test_viewer_denied_report_export(client):
    r = client.get(f"{P}/reports/export", params={"format": "csv"}, headers=DEV_HEADERS)
    assert r.status_code == 403


def test_viewer_denied_report_bundle(client):
    r = client.get(f"{P}/reports/bundle", headers=DEV_HEADERS)
    assert r.status_code == 403


def test_operator_allowed_report_bundle(client):
    r = client.get(f"{P}/reports/bundle", headers=OP_HEADERS)
    assert r.status_code == 200
    assert r.json().get("kind") == "qtelescope_bundle"


def test_viewer_denied_admin_observability_mutate_path(client):
    """Viewer cannot reach admin observability APIs (same class as export gates)."""
    for path in (
        f"{P}/admin/collector-executions",
        f"{P}/admin/ingestion-quality",
        f"{P}/admin/audit-log",
    ):
        assert client.get(path, headers=DEV_HEADERS).status_code == 403