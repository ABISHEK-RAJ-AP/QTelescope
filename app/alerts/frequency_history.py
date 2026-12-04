"""Attach stored same-qubit frequencies. Does not invent samples."""
from __future__ import annotations

from typing import Any, Dict, List

from sqlalchemy.orm import Session

from app.models.entities import QubitTelemetryModel


def attach_frequency_history(
    db: Session,
    backend_id: str,
    qubits: List[Dict[str, Any]],
    limit: int = 24,
) -> None:
    for qubit in qubits:
        idx = qubit.get("qubit_index")
        rows = (
            db.query(QubitTelemetryModel.frequency)
            .filter(
                QubitTelemetryModel.backend_id == backend_id,
                QubitTelemetryModel.qubit_index == idx,
                QubitTelemetryModel.frequency.isnot(None),
            )
            .order_by(QubitTelemetryModel.timestamp.desc())
            .limit(limit)
            .all()
        )
        history = [float(row[0]) for row in reversed(rows)]
        current = qubit.get("frequency")
        if current is not None:
            history.append(float(current))
        if len(history) >= 2:
            qubit["frequency_history_ghz"] = history
