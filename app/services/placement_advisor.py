"""Deterministic placement advisor (v1): ESP-style score + health exclusions. Advisory only."""
from __future__ import annotations

import math
from statistics import fmean
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.services.health_vector_builder import cached_health_vector


class PlacementRequest(BaseModel):
    n_qubits: int = Field(ge=1, le=512)
    n_one_qubit_gates: int = Field(default=0, ge=0)
    n_two_qubit_gates: int = Field(default=0, ge=0)
    depth: int = Field(default=1, ge=1)
    shots: int = Field(default=1024, ge=1)
    algorithm_family: Optional[str] = None
    urgency: Optional[str] = None  # low | normal | high


def _median_gate_error(q_rows: List[dict], key: str) -> Optional[float]:
    vals = [r.get(key) for r in q_rows if r.get(key) is not None]
    return fmean(vals) if vals else None


def _fidelity_to_error(rows: List[dict], fidelity_key: str) -> Optional[float]:
    errs = []
    for r in rows:
        f = r.get(fidelity_key)
        if f is not None:
            errs.append(max(0.0, 1.0 - float(f)))
    return fmean(errs) if errs else None


def _eligible_qubits(q_rows: List[dict]) -> List[dict]:
    out = []
    for r in q_rows:
        if (r.get("status") or "").upper() == "QUARANTINED":
            continue
        if r.get("state") == "RED":
            continue
        out.append(r)
    return out


def _esp_estimate(
    e1q: Optional[float],
    e2q: Optional[float],
    e_ro: Optional[float],
    n1: int,
    n2: int,
    shots: int,
) -> float:
    e1 = e1q if e1q is not None else 0.01
    e2 = e2q if e2q is not None else 0.02
    ero = e_ro if e_ro is not None else 0.02
    base = (1.0 - e1) ** max(n1, 1) * (1.0 - e2) ** max(n2, 0) * (1.0 - ero)
    # Shots affect sampling variance, not unitary success — light penalty only
    shot_factor = min(1.0, math.sqrt(shots) / math.sqrt(1024))
    return max(0.0, min(1.0, base * (0.85 + 0.15 * shot_factor)))


def advise_placement(db: Session, body: PlacementRequest) -> Dict[str, Any]:
    hv = cached_health_vector(db)
    rankings: List[Dict[str, Any]] = []
    exclusions: List[Dict[str, Any]] = []

    for backend in hv.get("backends") or []:
        bid = backend["backend_id"]
        q_rows = backend.get("qubits") or []
        eligible = _eligible_qubits(q_rows)
        greens = [q for q in eligible if q.get("state") == "GREEN"]
        unknowns = [q for q in eligible if q.get("state") == "UNKNOWN"]

        reasons: List[str] = []
        if len(eligible) < body.n_qubits:
            exclusions.append(
                {
                    "backend_id": bid,
                    "reason": "INSUFFICIENT_ELIGIBLE_QUBITS",
                    "detail": f"Need {body.n_qubits}, have {len(eligible)} after quarantine/RED exclusion",
                }
            )
            continue

        if backend.get("router") == "RED" and not greens:
            reasons.append("BACKEND_ADVISORY_RED")

        e1q = (
            _median_gate_error(q_rows, "gate_error_1q")
            or _fidelity_to_error(q_rows, "F_1q")
            or backend.get("gate_error_1q")
        )
        e2q = (
            _median_gate_error(q_rows, "gate_error_2q")
            or _fidelity_to_error(q_rows, "F_2q")
            or backend.get("gate_error_2q")
        )
        e_ro = _median_gate_error(q_rows, "readout_error") or backend.get("readout_error")

        family = (body.algorithm_family or "").lower()
        if family in ("qaoa", "vqe") and e2q is not None and e2q > 0.03:
            reasons.append("HIGH_2Q_ERROR_FOR_VARIATIONAL")

        esp = _esp_estimate(e1q, e2q, e_ro, body.n_one_qubit_gates, body.n_two_qubit_gates, body.shots)
        confidence = backend.get("confidence") or "limited"
        if unknowns:
            confidence = "limited"

        rankings.append(
            {
                "backend_id": bid,
                "backend_name": backend.get("backend_name"),
                "provider_id": backend.get("provider_id"),
                "estimated_success_probability": round(esp, 4),
                "eligible_qubit_count": len(eligible),
                "green_qubit_count": len(greens),
                "advisory_backend_state": backend.get("router"),
                "confidence": confidence,
                "cautions": reasons,
                "suggested_initial_layout": [q["qubit_index"] for q in greens[: body.n_qubits]]
                or [q["qubit_index"] for q in eligible[: body.n_qubits]],
            }
        )

    rankings.sort(key=lambda r: (-r["estimated_success_probability"], -r["green_qubit_count"]))

    return {
        "advisory": True,
        "label": "Deterministic placement advisor v1 (no ML)",
        "request": body.model_dump(),
        "ranked_backends": rankings,
        "exclusions": exclusions,
        "disclaimer": "Honors QUARANTINED and RED qubits. Does not compare modalities as a league table.",
    }