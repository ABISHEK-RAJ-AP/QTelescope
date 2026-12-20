"""Prometheus text exposition of fleet status. Scrape with `Authorization: Bearer $METRICS_TOKEN`."""
from __future__ import annotations

import hmac
import os
from typing import List, Optional

from fastapi import APIRouter, Depends, Header, HTTPException
from fastapi.responses import PlainTextResponse
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.env_profile import is_production_profile
from app.core.timeutil import utcnow
from app.models.entities import BackendModel, BackendTelemetryModel
from app.api.resources import build_qpu_resources

router = APIRouter(tags=["Observability"])


def _label(value: object) -> str:
    return str(value).replace("\\", "\\\\").replace('"', '\\"').replace("\n", " ")


def _authorize(authorization: Optional[str]) -> None:
    token = os.getenv("METRICS_TOKEN", "")
    if not token:
        if is_production_profile():
            raise HTTPException(status_code=404, detail="Not found")  # off in production until a token is set
        return
    presented = (authorization or "")[7:].strip() if (authorization or "").lower().startswith("bearer ") else ""
    if not hmac.compare_digest(presented, token):
        raise HTTPException(status_code=401, detail="Valid metrics token required.")


@router.get("/metrics", response_class=PlainTextResponse, include_in_schema=False)
def metrics(authorization: Optional[str] = Header(None), db: Session = Depends(get_db)):
    _authorize(authorization)
    latest = (
        db.query(BackendTelemetryModel.backend_id, func.max(BackendTelemetryModel.timestamp).label("ts"))
        .group_by(BackendTelemetryModel.backend_id)
        .subquery()
    )
    rows = (
        db.query(BackendModel, BackendTelemetryModel)
        .outerjoin(latest, latest.c.backend_id == BackendModel.backend_id)
        .outerjoin(
            BackendTelemetryModel,
            (BackendTelemetryModel.backend_id == latest.c.backend_id) & (BackendTelemetryModel.timestamp == latest.c.ts),
        )
        .filter(BackendModel.is_hidden.is_(False))
        .all()
    )
    now = utcnow().replace(tzinfo=None)
    out: List[str] = []

    def gauge(name: str, help_text: str, samples: List[str]) -> None:
        out.append(f"# HELP {name} {help_text}")
        out.append(f"# TYPE {name} gauge")
        out.extend(samples)

    online, jobs, qubits, age = [], [], [], []
    for backend, tel in rows:
        lab = f'backend="{_label(backend.backend_id)}",provider="{_label(backend.provider_id)}"'
        qubits.append(f"qtelescope_backend_qubits{{{lab}}} {int(backend.qubit_count or 0)}")
        if tel is None:
            continue
        online.append(f"qtelescope_backend_online{{{lab}}} {1 if tel.operational else 0}")
        if tel.pending_jobs is not None:  # unknown queue depth is omitted, never reported as 0
            jobs.append(f"qtelescope_backend_pending_jobs{{{lab}}} {int(tel.pending_jobs)}")
        if tel.timestamp is not None:
            age.append(f"qtelescope_backend_telemetry_age_seconds{{{lab}}} {max(0.0, (now - tel.timestamp).total_seconds()):.0f}")
    gauge("qtelescope_backend_online", "1 if the latest telemetry says the backend is operational.", online)
    gauge("qtelescope_backend_pending_jobs", "Pending jobs from the latest telemetry (omitted when unknown).", jobs)
    gauge("qtelescope_backend_qubits", "Qubit count of the backend.", qubits)
    gauge("qtelescope_backend_telemetry_age_seconds", "Seconds since the latest telemetry sample.", age)
    cal_age, drain = [], []
    for r in build_qpu_resources(db):
        lab = f'backend="{_label(r["backend_id"])}",provider="{_label(r["provider_id"])}"'
        if r["calibration_age_hours"] is not None:  # unknown calibration is omitted, never reported as 0
            cal_age.append(f"qtelescope_backend_calibration_age_hours{{{lab}}} {r['calibration_age_hours']}")
        drain.append(f"qtelescope_backend_drain_recommended{{{lab}}} {1 if r['drain_recommended'] else 0}")
    gauge("qtelescope_backend_calibration_age_hours", "Hours since the latest calibration snapshot (omitted when unknown).", cal_age)
    gauge("qtelescope_backend_drain_recommended", "1 when the QPU is not ONLINE or its calibration is stale; advisory only.", drain)
    return PlainTextResponse("\n".join(out) + "\n", media_type="text/plain; version=0.0.4")
