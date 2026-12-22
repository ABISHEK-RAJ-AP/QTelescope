"""Queue wait vs execution time from stored job timestamps."""
from __future__ import annotations

from collections.abc import Mapping
from datetime import datetime, timezone
from math import isfinite
from typing import Any, Dict, List, Optional


def _seconds_between(a: Optional[datetime], b: Optional[datetime]) -> Optional[float]:
    if a is None or b is None:
        return None
    # Stored legacy timestamps are UTC without an offset.
    a = a if a.tzinfo else a.replace(tzinfo=timezone.utc)
    b = b if b.tzinfo else b.replace(tzinfo=timezone.utc)
    seconds = (b - a).total_seconds()
    return seconds if seconds >= 0 else None


def job_timing_fields(job: Any) -> Dict[str, Any]:
    def field(name: str) -> Any:
        return job.get(name) if isinstance(job, Mapping) else getattr(job, name, None)

    started = field("started_at")
    queue_wait = _seconds_between(field("submitted_at"), started)
    runtime = field("runtime")
    if isinstance(runtime, (int, float)) and isfinite(runtime) and runtime >= 0:
        return {"queue_wait_s": queue_wait, "runtime": float(runtime), "runtime_source": "recorded"}

    runtime = _seconds_between(started, field("completed_at"))
    return {
        "queue_wait_s": queue_wait,
        "runtime": runtime,
        "runtime_source": "timestamps" if runtime is not None else None,
    }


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
        bid = job.get("backend_id") if isinstance(job, Mapping) else job.backend_id
        timing = job_timing_fields(job)
        qw = timing["queue_wait_s"]
        if qw is not None:
            queue_waits.append(qw)
            by_backend.setdefault(bid, {"queue_wait_s": [], "runtime_s": []})["queue_wait_s"].append(qw)

        rt = timing["runtime"]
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