"""Compare registry + provider capability to actual stored telemetry."""
from __future__ import annotations

from statistics import median
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.metrics.capabilities import metrics_for_provider
from app.metrics.registry import METRIC_REGISTRY
from app.providers.payload_field_manifest import pipeline_stage, vendor_paths_for_metric
from app.models.entities import (
    BackendModel,
    BackendTelemetryModel,
    CalibrationSnapshotModel,
    ConnectivityEdgeModel,
    GateTelemetryModel,
    JobRecordModel,
    QubitTelemetryModel,
)


def _latest_qubit_sample(db: Session, backend_id: str) -> Optional[QubitTelemetryModel]:
    return (
        db.query(QubitTelemetryModel)
        .filter(QubitTelemetryModel.backend_id == backend_id)
        .order_by(QubitTelemetryModel.timestamp.desc())
        .first()
    )


def backend_metric_coverage(db: Session, backend_id: str) -> Dict[str, Any]:
    backend = db.query(BackendModel).filter(BackendModel.backend_id == backend_id).first()
    if not backend:
        return {"backend_id": backend_id, "error": "not_found"}

    supported = metrics_for_provider(backend.provider_id)
    q = _latest_qubit_sample(db, backend_id)
    bt = (
        db.query(BackendTelemetryModel)
        .filter(BackendTelemetryModel.backend_id == backend_id)
        .order_by(BackendTelemetryModel.timestamp.desc())
        .first()
    )
    cal = (
        db.query(CalibrationSnapshotModel)
        .filter(CalibrationSnapshotModel.backend_id == backend_id)
        .order_by(CalibrationSnapshotModel.timestamp.desc())
        .first()
    )
    edges = db.query(ConnectivityEdgeModel).filter(ConnectivityEdgeModel.backend_id == backend_id).count()
    jobs = db.query(JobRecordModel).filter(JobRecordModel.backend_id == backend_id).count()
    g1 = (
        db.query(GateTelemetryModel)
        .filter(GateTelemetryModel.backend_id == backend_id)
        .order_by(GateTelemetryModel.timestamp.desc())
        .first()
    )
    # Gates from the same collection run as the newest row (1Q and 2Q are separate rows).
    gates = (
        db.query(GateTelemetryModel)
        .filter(GateTelemetryModel.backend_id == backend_id, GateTelemetryModel.timestamp == g1.timestamp)
        .all()
        if g1 is not None else []
    )

    mm = (q.modality_metrics or {}) if q is not None and isinstance(q.modality_metrics, dict) else {}
    observed: Dict[str, bool] = {
        "t1_us": q is not None and q.t1 is not None,
        "t2_us": q is not None and q.t2 is not None,
        "readout_error": q is not None and q.readout_error is not None,
        "frequency_ghz": q is not None and q.frequency is not None,
        "gate_error_1q": any(g.gate_error is not None and len(g.qubits or []) <= 1 for g in gates),
        "gate_error_2q": any(g.gate_error is not None and len(g.qubits or []) > 1 for g in gates),
        "gate_duration_ns": any(g.gate_duration is not None for g in gates),
        "queue_pending": bt is not None,
        "queue_wait_s": bt is not None and bt.estimated_wait_time is not None,
        "calibration_timestamp": cal is not None,
        "topology_edges": edges > 0
        or (
            (backend.topology_type or "") == "all_to_all"
            and (backend.backend_type or "").lower() == "simulator"
        )
        or (backend.topology_type or "") == "all_to_all",
        "job_status": jobs > 0,
        "t2_echo_us": bool(mm.get("t2_echo")) or (q is not None and getattr(q, "t2_echo", None) is not None),
    }

    latest = (
        db.query(QubitTelemetryModel)
        .filter(QubitTelemetryModel.backend_id == backend_id, QubitTelemetryModel.timestamp == q.timestamp)
        .all()
        if q is not None else []
    )

    def mid(rows, attr):
        vals = [getattr(r, attr) for r in rows if getattr(r, attr) is not None]
        return median(vals) if vals else None

    one_q = [g for g in gates if len(g.qubits or []) <= 1]
    two_q = [g for g in gates if len(g.qubits or []) > 1]
    values = {
        "t1_us": mid(latest, "t1"),
        "t2_us": mid(latest, "t2"),
        "readout_error": mid(latest, "readout_error"),
        "frequency_ghz": mid(latest, "frequency"),
        "gate_error_1q": mid(one_q, "gate_error"),
        "gate_error_2q": mid(two_q, "gate_error"),
        "gate_duration_ns": mid(gates, "gate_duration"),
        "queue_pending": bt.pending_jobs if bt is not None else None,
        "queue_wait_s": bt.estimated_wait_time if bt is not None else None,
        "topology_edges": edges,
        "job_status": jobs,
    }
    sample_times = [t.timestamp for t in (q, bt, cal) if t is not None and t.timestamp is not None]

    metrics: List[dict] = []
    for metric_id, meta in METRIC_REGISTRY.items():
        # Stored readings count even when the live adapter cannot poll them (ingest, import, demo).
        if observed.get(metric_id):
            state = "present"
        elif metric_id in supported:
            state = "missing"
        else:
            state = "unsupported"
        obs = observed.get(metric_id, False)
        metrics.append(
            {
                "metric_id": metric_id,
                "name": meta["name"],
                "unit": meta["unit"],
                "scope": meta["scope"],
                "group": meta.get("group"),
                "state": state,
                "value": values.get(metric_id),
                "pipeline_stage": pipeline_stage(
                    provider_id=backend.provider_id,
                    metric_id=metric_id,
                    observed=obs,
                ),
                "vendor_paths": vendor_paths_for_metric(backend.provider_id, metric_id),
            }
        )

    present_n = sum(1 for m in metrics if m["state"] == "present")
    return {
        "backend_id": backend_id,
        "backend_name": backend.backend_name,
        "provider_id": backend.provider_id,
        "qpu_modality": backend.qpu_modality,
        "supported_count": sum(1 for m in metrics if m["state"] != "unsupported"),
        "present_count": present_n,
        "metrics": metrics,
        "last_sample_at": max(sample_times).isoformat() if sample_times else None,
        "note": "missing ≠ zero — unsupported metrics are not collected by adapter.",
        "coverage_version": "v2",
    }
