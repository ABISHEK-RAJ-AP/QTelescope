"""Queue wait vs execution time from stored job timestamps."""
from __future__ import annotations

import statistics
from datetime import datetime
from typing import Any, Dict, List, Optional


def _seconds_between(a: Optional[datetime], b: Optional[datetime]) -> Optional[float]:
    if a is None or b is None:
        return None
    return max(0.0, (b - a).total_seconds())


def _percentile(sorted_vals: List[float], p: float) -> Optional[float]:
    if not sorted_vals:
        return None
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    k = (len(sorted_vals) - 1) * (p / 100.0)
    f = int(k)
    c = min(f + 1, len(sorted_vals) - 1)
    if f == c:
        return sorted_vals[f]
    return sorted_vals[f] + (sorted_vals[c] - sorted_vals[f]) * (k - f)


def _stats(vals: List[float]) -> Dict[str, Any]:
    if not vals:
        return {"count": 0, "p50_s": None, "p90_s": None}
    s = sorted(vals)
    return {
        "count": len(s),
        "p50_s": round(_percentile(s, 50) or 0, 2),
        "p90_s": round(_percentile(s, 90) or 0, 2),
        "min_s": round(s[0], 2),
        "max_s": round(s[-1], 2),
    }


def summarize_job_timing(jobs: List[Any]) -> Dict[str, Any]:
    queue_waits: List[float] = []
    runtimes: List[float] = []
    by_backend: Dict[str, Dict[str, List[float]]] = {}

    for job in jobs:
        bid = getattr(job, "backend_id", None) or job.get("backend_id")
        sub = getattr(job, "submitted_at", None) or job.get("submitted_at")
        sta = getattr(job, "started_at", None) or job.get("started_at")
        done = getattr(job, "completed_at", None) or job.get("completed_at")
        runtime = getattr(job, "runtime", None) if hasattr(job, "runtime") else job.get("runtime")

        qw = _seconds_between(sub, sta)
        if qw is not None:
            queue_waits.append(qw)
            by_backend.setdefault(bid, {"queue_wait_s": [], "runtime_s": []})["queue_wait_s"].append(qw)

        rt = float(runtime) if runtime is not None else _seconds_between(sta, done)
        if rt is not None:
            runtimes.append(rt)
            by_backend.setdefault(bid, {"queue_wait_s": [], "runtime_s": []})["runtime_s"].append(rt)

    per_backend = []
    for bid, buckets in sorted(by_backend.items()):
        per_backend.append(
            {
                "backend_id": bid,
                "queue_wait": _stats(buckets["queue_wait_s"]),
                "runtime": _stats(buckets["runtime_s"]),
            }
        )

    return {
        "sample_jobs": len(jobs),
        "queue_wait": _stats(queue_waits),
        "runtime": _stats(runtimes),
        "by_backend": per_backend,
        "methodology": "Queue wait = started_at − submitted_at when both exist; runtime uses stored runtime or completed_at − started_at.",
    }