"""Availability and calibration-cadence analytics derived from stored telemetry.

Pure functions: callers pass sorted samples, so every edge case is unit-testable.
Unknown time is never counted as up or down; it lowers `coverage_pct` instead.
"""
from __future__ import annotations

import datetime as dt
from statistics import median
from typing import Any, Dict, List, Optional, Sequence, Tuple

_MIN_GAP_CAP_S = 600.0  # a sample speaks for at most this long when the cadence is unknown
_GAP_FACTOR = 3.0  # ...or 3x the median sampling interval, whichever is larger


def _aware(ts: dt.datetime) -> dt.datetime:
    return ts if ts.tzinfo else ts.replace(tzinfo=dt.timezone.utc)


def compute_availability(
    samples: Sequence[Tuple[dt.datetime, bool]],
    window_start: dt.datetime,
    window_end: dt.datetime,
) -> Dict[str, Any]:
    """samples: (timestamp, operational) sorted ascending, ideally including the last sample before the window."""
    window_start, window_end = _aware(window_start), _aware(window_end)
    window_s = max(0.0, (window_end - window_start).total_seconds())
    pts = sorted(((_aware(t), bool(up)) for t, up in samples), key=lambda p: p[0])
    pts = [p for p in pts if p[0] <= window_end]
    in_window = [p for p in pts if p[0] >= window_start]
    base: Dict[str, Any] = {
        "window_seconds": window_s,
        "sample_count": len(in_window),
        "availability_pct": None,
        "coverage_pct": 0.0,
        "up_seconds": 0.0,
        "down_seconds": 0.0,
        "unknown_seconds": window_s,
        "outage_count": 0,
        "outages": [],
        "longest_outage_seconds": None,
        "mttr_seconds": None,
        "mtbf_seconds": None,
        "current_state": None,
        "status": "NO_DATA",
    }
    if not pts or window_s <= 0:
        return base

    gaps = [(b[0] - a[0]).total_seconds() for a, b in zip(pts, pts[1:]) if b[0] > a[0]]
    cap = max(_MIN_GAP_CAP_S, _GAP_FACTOR * median(gaps)) if gaps else _MIN_GAP_CAP_S

    up_s = down_s = 0.0
    outages: List[Dict[str, Any]] = []
    open_outage: Optional[List[Any]] = None  # [start, end]
    for i, (ts, up) in enumerate(pts):
        nxt = pts[i + 1][0] if i + 1 < len(pts) else window_end
        holds_until = min(nxt, ts + dt.timedelta(seconds=cap))
        seg_start, seg_end = max(ts, window_start), min(holds_until, window_end)
        seg = max(0.0, (seg_end - seg_start).total_seconds())
        if seg > 0:
            if up:
                up_s += seg
            else:
                down_s += seg
        if not up and seg > 0:
            if open_outage and open_outage[1] >= seg_start:
                open_outage[1] = seg_end
            else:
                open_outage = [seg_start, seg_end]
                outages.append(open_outage)
        elif up:
            open_outage = None

    known = up_s + down_s
    out_rows = [
        {
            "start": s.isoformat(),
            "end": e.isoformat(),
            "duration_seconds": (e - s).total_seconds(),
            "ongoing": e >= window_end - dt.timedelta(seconds=1) and not pts[-1][1],
        }
        for s, e in outages
    ]
    durations = [r["duration_seconds"] for r in out_rows]
    completed = [r for r in out_rows if not r["ongoing"]]
    base.update(
        sample_count=len(in_window),
        up_seconds=up_s,
        down_seconds=down_s,
        unknown_seconds=max(0.0, window_s - known),
        coverage_pct=round(100.0 * known / window_s, 2),
        availability_pct=round(100.0 * up_s / known, 3) if known > 0 else None,
        outage_count=len(out_rows),
        outages=out_rows,
        longest_outage_seconds=max(durations) if durations else None,
        mttr_seconds=(sum(r["duration_seconds"] for r in completed) / len(completed)) if completed else None,
        mtbf_seconds=(up_s / len(out_rows)) if out_rows and up_s > 0 else None,
        current_state="UP" if pts[-1][1] else "DOWN",
        status="OK" if known > 0 else "NO_DATA",
    )
    return base


def compute_calibration_cadence(
    calibration_times: Sequence[dt.datetime],
    now: dt.datetime,
    *,
    overdue_factor: float = 1.5,
) -> Dict[str, Any]:
    """calibration_times: calibration timestamps reported by the provider (duplicates allowed)."""
    now = _aware(now)
    ts = sorted({_aware(t) for t in calibration_times})
    out: Dict[str, Any] = {
        "distinct_calibrations": len(ts),
        "last_calibration": ts[-1].isoformat() if ts else None,
        "age_hours": round((now - ts[-1]).total_seconds() / 3600.0, 2) if ts else None,
        "median_interval_hours": None,
        "min_interval_hours": None,
        "max_interval_hours": None,
        "expected_next": None,
        "overdue_hours": None,
        "status": "NO_DATA" if not ts else "INSUFFICIENT_DATA",
    }
    if len(ts) < 3:  # fewer than 2 intervals: any "cadence" would be a guess
        return out
    iv = [(b - a).total_seconds() / 3600.0 for a, b in zip(ts, ts[1:])]
    med = median(iv)
    expected = ts[-1] + dt.timedelta(hours=med)
    late_h = (now - expected).total_seconds() / 3600.0
    out.update(
        median_interval_hours=round(med, 2),
        min_interval_hours=round(min(iv), 2),
        max_interval_hours=round(max(iv), 2),
        expected_next=expected.isoformat(),
        overdue_hours=round(max(0.0, late_h), 2),
        status="OVERDUE" if out["age_hours"] > med * overdue_factor else "REGULAR",
    )
    return out
