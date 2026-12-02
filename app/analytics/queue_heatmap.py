"""Hour-of-week queue depth from stored backend_telemetry (not vendor SLA)."""
from __future__ import annotations

from collections import defaultdict
from datetime import timedelta
from statistics import fmean
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.entities import BackendTelemetryModel, utcnow


def build_submit_heatmap(
    db: Session,
    *,
    backend_id: Optional[str] = None,
    days: int = 14,
) -> Dict[str, Any]:
    days = max(1, min(days, 90))
    cutoff = utcnow() - timedelta(days=days)
    q = db.query(BackendTelemetryModel).filter(BackendTelemetryModel.timestamp >= cutoff)
    if backend_id:
        q = q.filter(BackendTelemetryModel.backend_id == backend_id)

    buckets: Dict[tuple, List[float]] = defaultdict(list)
    for row in q:
        if row.pending_jobs is None or row.timestamp is None:
            continue
        ts = row.timestamp
        key = (ts.weekday(), ts.hour)
        buckets[key].append(float(row.pending_jobs))

    cells: List[Dict[str, Any]] = []
    for dow in range(7):
        for hour in range(24):
            vals = buckets.get((dow, hour), [])
            cells.append(
                {
                    "dow": dow,
                    "hour": hour,
                    "pending_mean": round(fmean(vals), 2) if vals else None,
                    "samples": len(vals),
                }
            )

    best = sorted(
        [c for c in cells if c["pending_mean"] is not None and c["samples"] >= 2],
        key=lambda c: c["pending_mean"],
    )
    return {
        "backend_id": backend_id,
        "days": days,
        "cells": cells,
        "best_slots": best[:5],
        "methodology": "Mean pending_jobs per UTC weekday/hour from backend_telemetry samples.",
        "degraded": not any(c["samples"] > 0 for c in cells),
    }