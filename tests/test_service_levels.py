"""Success rate, queue wait and daily buckets used on the overview."""
import datetime as dt
from types import SimpleNamespace as Job

from app.analytics.service_levels import daily_outcomes, job_figures


def _job(status, at, wait=None):
    return Job(status=status, submitted_at=at, started_at=None if wait is None else at + dt.timedelta(seconds=wait), completed_at=None, runtime=None)


def test_success_ignores_unfinished_and_cancelled():
    at = dt.datetime(2026, 12, 22, 10)
    out = job_figures([_job("COMPLETED", at, 10), _job("FAILED", at, 30), _job("CANCELLED", at), _job("QUEUED", at)])
    assert (out["success_pct"], out["queue_wait_median_s"], out["queue_wait_max_s"], out["jobs"]) == (50.0, 20.0, 30.0, 4)
    assert job_figures([])["success_pct"] is None


def test_days_follow_ist():
    now = dt.datetime(2026, 12, 22, 12)
    late = _job("COMPLETED", dt.datetime(2026, 12, 21, 20))  # 01:30 IST on the 22nd
    rows = daily_outcomes([late], 2, now)
    assert [(r["date"], r["completed"]) for r in rows] == [("2026-12-21", 0), ("2026-12-22", 1)]
