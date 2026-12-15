import datetime as dt

from fastapi.testclient import TestClient

from app.analytics.reliability import compute_availability, compute_calibration_cadence
from app.main import app

T0 = dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc)


def _h(n):
    return T0 + dt.timedelta(hours=n)


def _series(states, step_min=5):
    return [(T0 + dt.timedelta(minutes=step_min * i), up) for i, up in enumerate(states)]


def test_no_samples_is_no_data_not_100_percent():
    r = compute_availability([], T0, _h(1))
    assert r["status"] == "NO_DATA" and r["availability_pct"] is None and r["coverage_pct"] == 0.0


def test_all_up_and_one_outage():
    states = [True] * 6 + [False] * 6 + [True] * 12  # 5-minute samples over 2h
    r = compute_availability(_series(states), T0, _h(2))
    assert r["outage_count"] == 1
    assert r["outages"][0]["duration_seconds"] == 30 * 60
    assert 74.0 < r["availability_pct"] < 76.0
    assert r["current_state"] == "UP" and r["mttr_seconds"] == 30 * 60


def test_gap_is_unknown_not_up():
    samples = _series([True, True, True]) + [(_h(3), True)]  # silent from ~00:10 to 03:00
    r = compute_availability(samples, T0, _h(4))
    assert r["coverage_pct"] < 60.0
    assert r["unknown_seconds"] > 0


def test_ongoing_outage_has_no_mttr():
    r = compute_availability(_series([True, True, False, False, False]), T0, T0 + dt.timedelta(minutes=25))
    assert r["current_state"] == "DOWN" and r["outage_count"] == 1
    assert r["outages"][0]["ongoing"] is True and r["mttr_seconds"] is None


def test_naive_timestamps_accepted():
    naive = [(t.replace(tzinfo=None), up) for t, up in _series([True, True, False])]
    assert compute_availability(naive, T0, _h(1))["sample_count"] == 3


def test_cadence_regular_overdue_and_sparse():
    times = [_h(24 * i) for i in range(5)]  # daily
    reg = compute_calibration_cadence(times, _h(24 * 4 + 6))
    assert reg["status"] == "REGULAR" and reg["median_interval_hours"] == 24.0
    late = compute_calibration_cadence(times, _h(24 * 4 + 40))
    assert late["status"] == "OVERDUE" and late["overdue_hours"] == 16.0
    assert compute_calibration_cadence(times[:2], _h(100))["status"] == "INSUFFICIENT_DATA"
    assert compute_calibration_cadence([], _h(1))["status"] == "NO_DATA"
    dup = compute_calibration_cadence([_h(0), _h(0), _h(0)], _h(1))
    assert dup["distinct_calibrations"] == 1


def test_endpoints_404_and_validation():
    c = TestClient(app)
    assert c.get("/api/v1/backends/does_not_exist/availability").status_code == 404
    assert c.get("/api/v1/backends/does_not_exist/calibration-cadence").status_code == 404
    assert c.get("/api/v1/backends/x/availability?days=0").status_code == 422
    assert c.get("/api/v1/backends/x/availability?days=999").status_code == 422
