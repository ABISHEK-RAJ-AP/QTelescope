"""Per-backend service figures from stored samples and job records. Missing data stays None."""
from __future__ import annotations

import datetime as dt
from typing import Any, Dict, List

from app.analytics.job_timing import job_timing_fields
from app.analytics.reliability import compute_availability

_IST = dt.timedelta(hours=5, minutes=30)


def job_figures(jobs: List[Any]) -> Dict[str, Any]:
    done = sum(j.status == "COMPLETED" for j in jobs)
    failed = sum(j.status == "FAILED" for j in jobs)
    timing = [job_timing_fields(j) for j in jobs]
    waits = sorted(t["queue_wait_s"] for t in timing if t["queue_wait_s"] is not None)
    mid = len(waits) // 2
    return {
        "jobs": len(jobs),
        # Cancelled, queued and running jobs have no outcome, so they are left out.
        "success_pct": round(100.0 * done / (done + failed), 1) if done + failed else None,
        "queue_wait_median_s": (waits[mid] + waits[~mid]) / 2 if waits else None,
        "queue_wait_max_s": waits[-1] if waits else None,
        "runtime_s": sum(t["runtime"] or 0.0 for t in timing),
    }


def daily_outcomes(jobs: List[Any], days: int, now: dt.datetime) -> List[Dict[str, Any]]:
    """Completed and failed jobs per IST day, oldest first, empty days included. Times are naive UTC."""
    today = (now + _IST).date()
    rows = {today - dt.timedelta(days=i): [0, 0] for i in range(days - 1, -1, -1)}
    for job in jobs:
        bucket = rows.get((job.submitted_at + _IST).date())
        if bucket is None:
            continue
        if job.status == "COMPLETED":
            bucket[0] += 1
        elif job.status == "FAILED":
            bucket[1] += 1
    return [{"date": d.isoformat(), "completed": c, "failed": f} for d, (c, f) in rows.items()]


def availability_figures(samples, start: dt.datetime, end: dt.datetime) -> Dict[str, Any]:
    a = compute_availability(samples, start, end)
    return {k: a[k] for k in ("availability_pct", "coverage_pct", "outage_count", "mttr_seconds")}
