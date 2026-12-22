"""Booking rules, quotas and metering."""
from datetime import datetime, timedelta, timezone

import pytest

from app.services import governance_controls as c

NOW = datetime(2026, 12, 10, 12, tzinfo=timezone.utc)


def _row(start_h, hours, **extra):
    start = NOW + timedelta(hours=start_h)
    return {"reservation_id": extra.pop("rid", f"r{start_h}"), "resource_ref": "d1", "project_id": "p",
            "state": "active", "window_start": start.isoformat(), "window_end": (start + timedelta(hours=hours)).isoformat(), **extra}


def _policy(**rules):
    policy = c.load_policy("nobody")
    policy["rules"].update(rules)
    return policy


def _check(policy, row, existing=(), **kw):
    return c.violations(policy, row, list(existing), now=NOW, **kw)


def test_no_limits_by_default():
    assert _check(_policy(), _row(1, 5000), [_row(1, 2, rid="x")]) == []


def test_each_rule_and_its_boundary():
    assert _check(_policy(max_hours=4), _row(1, 4)) == [] and _check(_policy(max_hours=4), _row(1, 4.01))
    assert _check(_policy(min_minutes=30), _row(1, 0.5)) == [] and _check(_policy(min_minutes=30), _row(1, 0.49))
    assert _check(_policy(min_notice_hours=2), _row(2, 1)) == [] and _check(_policy(min_notice_hours=2), _row(1.9, 1))
    assert _check(_policy(max_advance_days=1), _row(24, 1)) == [] and _check(_policy(max_advance_days=1), _row(25, 1))
    assert _check(_policy(max_open_per_project=1), _row(9, 1), [_row(1, 1)])
    assert _check(_policy(require_project=True), _row(1, 1, project_id=None))
    assert _check(_policy(), _row(1, -1)) == ["End must be after start."]


def test_double_booking_buffer_and_approval():
    held = [_row(1, 2, rid="held")]
    rules = _policy(block_double_booking=True)
    assert _check(rules, _row(3, 1), held) == []
    assert _check(rules, _row(2.9, 1), held)
    assert _check(_policy(block_double_booking=True, buffer_minutes=30), _row(3.2, 1), held)
    pending = [_row(1, 2, rid="other", state="requested")]
    assert _check(rules, _row(1, 2), pending) and _check(rules, _row(1, 2), pending, approving=True) == []


def test_blocked_period_and_monthly_hours():
    policy = _policy()
    policy["blackouts"] = [{"resource_ref": "*", "start": _row(5, 1)["window_start"], "end": _row(6, 1)["window_end"], "reason": "Cooldown"}]
    assert "Cooldown" in _check(policy, _row(5, 1))[0]
    policy = _policy()
    policy["quotas"] = [{"project_id": "*", "dimension": "reservation_hours_month", "limit": 10}]
    assert _check(policy, _row(20, 4), [_row(1, 6)]) == []
    assert _check(policy, _row(20, 4.5), [_row(1, 6)])
    policy["quotas"].append({"project_id": "p", "dimension": "reservation_hours_month", "limit": 100})
    assert _check(policy, _row(20, 40), [_row(1, 6)]) == []


def test_released_early_and_cancelled_hours():
    assert c.booked_hours(_row(0, 4, state="cancelled")) == 0
    assert c.booked_hours(_row(0, 4, state="released", updated_at=(NOW + timedelta(hours=1)).isoformat())) == 1
    assert c.booked_hours(_row(0, 4, state="released", updated_at=(NOW - timedelta(hours=1)).isoformat())) == 0


def test_times_without_offset_are_utc():
    assert _check(_policy(block_double_booking=True), _row(1, 1),
                  [{"resource_ref": "d1", "state": "active", "window_start": "2026-12-10T13:00:00", "window_end": "2026-12-10T14:00:00"}])


def test_warn_only_hours_limit_does_not_block():
    policy = _policy()
    policy["quotas"] = [{"project_id": "*", "dimension": "reservation_hours_month", "limit": 1, "mode": "warn"}]
    assert _check(policy, _row(20, 4)) == []


def test_reject_needs_a_reason_and_check_in_window(tmp_path, monkeypatch):
    from app.services import governance_reservations as r

    monkeypatch.setattr(r, "_STORE", tmp_path / "r.json")
    soon = datetime.now(timezone.utc) + timedelta(minutes=5)
    row = r.create_reservation("t", resource_ref="d", project_id=None, window_start=soon.isoformat(),
                               window_end=(soon + timedelta(hours=1)).isoformat(), purpose="x", actor="a")
    with pytest.raises(ValueError):
        r.transition_reservation("t", row["reservation_id"], state="rejected", actor="b")
    with pytest.raises(ValueError):
        r.check_in("t", row["reservation_id"], actor="a")
    r.transition_reservation("t", row["reservation_id"], state="active", actor="b")
    assert r.check_in("t", row["reservation_id"], actor="a")["checked_in_at"]


def test_device_settings_close_or_cap_one_device():
    policy = _policy()
    policy["devices"] = {"d1": {"bookable": False}}
    assert _check(policy, _row(1, 1)) and _check(policy, _row(1, 1), approving=True) == []
    policy["devices"] = {"d1": {"bookable": True, "max_hours": 2}}
    assert _check(policy, _row(1, 2)) == [] and _check(policy, _row(1, 3))
    assert _check(policy, _row(1, 3, resource_ref="d2")) == []


def test_a_past_request_cannot_be_approved():
    assert _check(_policy(), _row(-5, 1), approving=True) == ["This booking's time has already passed."]


def test_access_check_allows_only_the_holding_project(monkeypatch):
    from app.api.governance import controls as api
    now = datetime.now(timezone.utc)
    held = {**_row(-1, 3, state="active"), "reservation_id": "r1",
            "window_start": (now - timedelta(hours=1)).isoformat(), "window_end": (now + timedelta(hours=2)).isoformat()}
    monkeypatch.setattr(api, "list_reservations", lambda *a, **k: [held])
    ask = lambda project: api.access_check(resource_ref=held["resource_ref"], project_id=project, role="PlatformAdmin", tenant_id="t")
    assert ask(held["project_id"])["allowed"] is True
    assert ask("someone-else")["allowed"] is False
