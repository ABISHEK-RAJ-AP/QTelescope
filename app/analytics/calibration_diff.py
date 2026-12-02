"""Compare qubit metrics across the two most recent calibration events."""
from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.models.entities import CalibrationSnapshotModel, QubitTelemetryModel


def _latest_qubit_map(
    db: Session,
    backend_id: str,
    at_or_before: datetime,
) -> Dict[int, Dict[str, Optional[float]]]:
    rows = (
        db.query(QubitTelemetryModel)
        .filter(
            QubitTelemetryModel.backend_id == backend_id,
            QubitTelemetryModel.timestamp <= at_or_before,
        )
        .order_by(QubitTelemetryModel.timestamp.desc())
        .limit(4000)
        .all()
    )
    out: Dict[int, Dict[str, Optional[float]]] = {}
    for r in rows:
        if r.qubit_index in out:
            continue
        out[r.qubit_index] = {
            "t1": r.t1,
            "t2": r.t2,
            "readout_error": r.readout_error,
            "observed_at": r.timestamp.isoformat() if r.timestamp else None,
        }
    return out


def build_calibration_diff(db: Session, backend_id: str, top_n: int = 12) -> Dict[str, Any]:
    snaps = (
        db.query(CalibrationSnapshotModel)
        .filter(CalibrationSnapshotModel.backend_id == backend_id)
        .order_by(CalibrationSnapshotModel.calibration_timestamp.desc())
        .limit(2)
        .all()
    )
    if len(snaps) < 2:
        return {
            "backend_id": backend_id,
            "degraded": True,
            "message": "Need at least two calibration snapshots to compute a diff.",
            "improved": [],
            "degraded_qubits": [],
        }

    newer, older = snaps[0], snaps[1]
    new_map = _latest_qubit_map(db, backend_id, newer.calibration_timestamp)
    old_map = _latest_qubit_map(db, backend_id, older.calibration_timestamp)

    deltas: List[Dict[str, Any]] = []
    for idx in sorted(set(new_map.keys()) | set(old_map.keys())):
        n = new_map.get(idx) or {}
        o = old_map.get(idx) or {}
        if n.get("t1") is None or o.get("t1") is None:
            continue
        dt1 = float(n["t1"]) - float(o["t1"])
        dro = None
        if n.get("readout_error") is not None and o.get("readout_error") is not None:
            dro = float(n["readout_error"]) - float(o["readout_error"])
        deltas.append(
            {
                "qubit_index": idx,
                "t1_delta_us": round(dt1, 3),
                "readout_delta": round(dro, 5) if dro is not None else None,
                "t1_new_us": n.get("t1"),
                "t1_old_us": o.get("t1"),
            }
        )

    improved = sorted(
        [d for d in deltas if d["t1_delta_us"] > 0.5],
        key=lambda d: -d["t1_delta_us"],
    )[:top_n]
    degraded_qubits = sorted(
        [d for d in deltas if d["t1_delta_us"] < -0.5],
        key=lambda d: d["t1_delta_us"],
    )[:top_n]

    return {
        "backend_id": backend_id,
        "degraded": False,
        "newer_calibration": {
            "identifier": newer.calibration_identifier,
            "timestamp": newer.calibration_timestamp.isoformat(),
        },
        "older_calibration": {
            "identifier": older.calibration_identifier,
            "timestamp": older.calibration_timestamp.isoformat(),
        },
        "qubits_compared": len(deltas),
        "improved": improved,
        "degraded_qubits": degraded_qubits,
        "methodology": "Per-qubit T1 at last telemetry before each calibration timestamp; improved = ΔT1 > 0.5 µs.",
    }