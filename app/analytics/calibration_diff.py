"""Compare qubit metrics across the two most recent calibration events."""
from __future__ import annotations

from datetime import datetime, timedelta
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
        .order_by(CalibrationSnapshotModel.calibration_timestamp.desc(), CalibrationSnapshotModel.timestamp.desc())
        .limit(200)
        .all()
    )
    # Every collection stores a snapshot; keep the latest fetch of each different calibration.
    by_calibration: dict = {}
    for s in snaps:
        by_calibration.setdefault(s.calibration_timestamp, s)
    snaps = list(by_calibration.values())
    if len(snaps) < 2:
        return {
            "backend_id": backend_id,
            "degraded": True,
            "message": "Need at least two calibration snapshots to compute a diff.",
            "improved": [],
            "degraded_qubits": [],
        }

    newer, older = snaps[0], snaps[1]
    # Readings are stamped when fetched, so take the ones stored with that fetch.
    new_map = _latest_qubit_map(db, backend_id, newer.timestamp + timedelta(seconds=5))
    old_map = _latest_qubit_map(db, backend_id, older.timestamp + timedelta(seconds=5))

    deltas: List[Dict[str, Any]] = []
    for idx in sorted(set(new_map.keys()) | set(old_map.keys())):
        n = new_map.get(idx) or {}
        o = old_map.get(idx) or {}
        # The same stored reading on both sides is not a comparison.
        if n.get("t1") is None or o.get("t1") is None or n["observed_at"] == o["observed_at"]:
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

    if not deltas:
        return {
            "backend_id": backend_id,
            "degraded": True,
            "message": "No separate readings for the last two calibrations yet.",
            "improved": [],
            "degraded_qubits": [],
        }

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
        "improved_count": sum(d["t1_delta_us"] > 0.5 for d in deltas),
        "degraded_count": sum(d["t1_delta_us"] < -0.5 for d in deltas),
        "readout_worse_count": sum((d["readout_delta"] or 0) > 0.005 for d in deltas),
        "improved": improved,
        "degraded_qubits": degraded_qubits,
        "methodology": "Per-qubit T1 stored with the latest fetch of each calibration; improved = ΔT1 > 0.5 µs.",
    }