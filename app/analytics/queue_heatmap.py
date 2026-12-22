"""Hour-of-week queue depth from stored backend_telemetry (not vendor SLA)."""
from __future__ import annotations

from collections import defaultdict
from datetime import timedelta
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

from app.core.timeutil import utcnow
from app.models.entities import BackendModel, BackendTelemetryModel
from app.services.fleet_visibility import fleet_backends_query


def build_submit_heatmap(
    db: Session,
    *,
    backend_id: Optional[str] = None,
    days: int = 14,
) -> Dict[str, Any]:
    days = max(1, min(days, 90))
    now = utcnow().replace(tzinfo=None)
    cutoff = now - timedelta(days=days)
    visible_ids = fleet_backends_query(db).with_entities(BackendModel.backend_id).statement
    q = db.query(BackendTelemetryModel.timestamp, BackendTelemetryModel.pending_jobs).filter(
        BackendTelemetryModel.timestamp.between(cutoff, now),
        BackendTelemetryModel.pending_jobs.is_not(None),
        BackendTelemetryModel.backend_id.in_(visible_ids),
    )
    if backend_id:
        q = q.filter(BackendTelemetryModel.backend_id == backend_id)

    buckets = defaultdict(lambda: (0, 0))
    for ts, pending in q.yield_per(1000):
        key = (ts.weekday(), ts.hour)
        total, count = buckets[key]
        buckets[key] = (total + pending, count + 1)

    cells = []
    for dow in range(7):
        for hour in range(24):
            total, count = buckets[(dow, hour)]
            cells.append(
                {
                    "dow": dow,
                    "hour": hour,
                    "pending_mean": round(total / count, 2) if count else None,
                    "samples": count,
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