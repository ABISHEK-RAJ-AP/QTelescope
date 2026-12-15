import datetime as dt
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.services import alert_notifier as n

NOON = dt.datetime(2026, 12, 14, 12, 0, tzinfo=dt.timezone.utc)


def _alert(sev="CRITICAL", backend="rigetti_a", typ="LOW_T1", rtype="BACKEND"):
    return SimpleNamespace(severity=sev, alert_type=typ, message="m", resource_type=rtype, resource_id=backend)


@pytest.fixture(autouse=True)
def _path(tmp_path, monkeypatch):
    monkeypatch.setenv("ALERT_NOTIFY_PATH", str(tmp_path / "ch.json"))
    monkeypatch.setenv("ENFORCE_RBAC", "false")


def test_validation_rejects_bad_input():
    for bad in [
        {"type": "sms", "target": "x"},
        {"type": "email", "target": "not-an-email"},
        {"type": "webhook", "target": "http://evil.example.com/x"},  # http, not loopback
        {"type": "webhook", "target": "https://evil.example.com/x"},  # https but not allow-listed
        {"type": "slack", "target": "https://hooks.slack.com/x", "min_severity": "LOUD"},
        {"type": "slack", "target": "https://hooks.slack.com/x", "quiet_hours": {"start": "25:00", "end": "06:00"}},
        {"type": "slack", "target": "https://hooks.slack.com/x", "quiet_hours": {"start": "08:00", "end": "08:00"}},
    ]:
        with pytest.raises(ValueError):
            n.validate_channel(bad)
    ok = n.validate_channel({"type": "slack", "target": "https://hooks.slack.com/services/T/B/x", "alert_types": ["low_t1"]})
    assert ok["alert_types"] == ["LOW_T1"] and ok["min_severity"] == "WARNING"
    assert n.validate_channel({"type": "webhook", "target": "http://localhost:9000/hook"})["enabled"] is True


def test_selection_filters():
    ch = n.validate_channel({"type": "webhook", "target": "http://localhost/x", "min_severity": "WARNING", "backends": ["rigetti_a"]})
    alerts = [_alert("INFO"), _alert("WARNING"), _alert("CRITICAL", backend="other"), _alert("CRITICAL", backend="rigetti_a_Q7", rtype="QUBIT")]
    got = n.select_alerts(ch, alerts, NOON)
    assert [a.severity for a in got] == ["WARNING", "CRITICAL"] and got[1].resource_id == "rigetti_a_Q7"
    ch["enabled"] = False
    assert n.select_alerts(ch, alerts, NOON) == []


def test_quiet_hours_wrap_midnight_and_critical_bypass():
    quiet = {"start": "22:00", "end": "06:00", "utc_offset_minutes": 0, "critical_bypasses": True}
    assert n.in_quiet_hours(quiet, NOON.replace(hour=23)) and n.in_quiet_hours(quiet, NOON.replace(hour=3))
    assert not n.in_quiet_hours(quiet, NOON)
    assert n.in_quiet_hours({**quiet, "utc_offset_minutes": 600}, NOON.replace(hour=14))  # 14:00 UTC = 00:00 local
    ch = n.validate_channel({"type": "webhook", "target": "http://localhost/x", "min_severity": "INFO", "quiet_hours": quiet})
    night = NOON.replace(hour=2)
    assert [a.severity for a in n.select_alerts(ch, [_alert("WARNING"), _alert("CRITICAL")], night)] == ["CRITICAL"]
    ch["quiet_hours"]["critical_bypasses"] = False
    assert n.select_alerts(ch, [_alert("CRITICAL")], night) == []


def test_message_is_capped():
    lines = n.format_lines([_alert() for _ in range(30)])
    assert len(lines) == n.MAX_LINES_PER_MESSAGE + 1 and lines[-1].endswith("10 more alert(s).")


def test_dispatch_posts_once_per_channel_and_survives_failure(monkeypatch):
    n.upsert_channel({"type": "slack", "target": "https://hooks.slack.com/services/x", "min_severity": "CRITICAL"})
    n.upsert_channel({"type": "webhook", "target": "http://localhost:1/a", "min_severity": "WARNING"})
    sent = []

    def fake_post(url, body, timeout=8.0):
        sent.append((url, body))
        if "slack" in url:
            raise RuntimeError("boom")  # first channel crashes; the second must still run
        return {"ok": True, "status": 200}

    monkeypatch.setattr(n, "_post_json", fake_post)
    res = n.dispatch_alerts([_alert("WARNING"), _alert("CRITICAL")], now_utc=NOON)
    assert len(sent) == 2 and len(res) == 2
    hook = next(b for u, b in sent if "localhost" in u)
    assert len(hook["lines"]) == 2
    slack = next(r for r in res if r["alerts"] == 1)
    assert slack["ok"] is False
    assert any(r["ok"] for r in res)


def test_api_masks_secret_and_validates():
    c = TestClient(app)
    r = c.post("/api/v1/notification-channels", json={"type": "slack", "target": "https://hooks.slack.com/services/T0/B0/SECRET", "name": "ops"})
    assert r.status_code == 201
    body = r.json()
    assert "SECRET" not in r.text and body["target_masked"] == "https://hooks.slack.com/…"
    listed = c.get("/api/v1/notification-channels").json()
    assert "SECRET" not in str(listed) and len(listed["channels"]) == 1
    assert c.post("/api/v1/notification-channels", json={"type": "webhook", "target": "https://evil.example.com/"}).status_code == 422
    cid = body["id"]
    assert c.put(f"/api/v1/notification-channels/{cid}", json={"type": "email", "target": "a@b.co", "min_severity": "CRITICAL"}).json()["type"] == "email"
    assert c.put("/api/v1/notification-channels/nope", json={"type": "email", "target": "a@b.co"}).status_code == 404
    assert c.delete(f"/api/v1/notification-channels/{cid}").status_code == 200
    assert c.delete(f"/api/v1/notification-channels/{cid}").status_code == 404
    assert c.post("/api/v1/notification-channels/nope/test").status_code == 404


def test_email_without_smtp_reports_failure_not_success():
    ch = n.validate_channel({"type": "email", "target": "a@b.co"})
    res = n.send_to_channel(ch, ["x"], title="t")
    assert res["ok"] is False
