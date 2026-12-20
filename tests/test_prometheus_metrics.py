from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_metrics_open_in_dev_and_well_formed(monkeypatch):
    monkeypatch.delenv("METRICS_TOKEN", raising=False)
    monkeypatch.delenv("QRE_PROFILE", raising=False)
    monkeypatch.delenv("ENVIRONMENT", raising=False)
    r = client.get("/metrics")
    assert r.status_code == 200
    assert "# TYPE qtelescope_backend_online gauge" in r.text
    assert "# TYPE qtelescope_backend_drain_recommended gauge" in r.text
    assert "# TYPE qtelescope_backend_calibration_age_hours gauge" in r.text


def test_metrics_token_required_when_set(monkeypatch):
    monkeypatch.setenv("METRICS_TOKEN", "s3cret-token")
    assert client.get("/metrics").status_code == 401
    assert client.get("/metrics", headers={"Authorization": "Bearer wrong"}).status_code == 401
    assert client.get("/metrics", headers={"Authorization": "Bearer s3cret-token"}).status_code == 200


def test_metrics_hidden_in_production_without_token(monkeypatch):
    monkeypatch.delenv("METRICS_TOKEN", raising=False)
    monkeypatch.setenv("QRE_PROFILE", "production")
    assert client.get("/metrics").status_code == 404
