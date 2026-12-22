"""Deterministic placement advisor (v1): ESP-style score + health exclusions. Advisory only."""
from __future__ import annotations

import math
from statistics import fmean
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.analytics.topology_eligibility import coupling_block_reason
from app.models.entities import BackendModel, BackendTelemetryModel, ConnectivityEdgeModel
from app.services.health_vector_builder import cached_health_vector


class PlacementRequest(BaseModel):
    n_qubits: int = Field(ge=1, le=512)
    n_one_qubit_gates: int = Field(default=0, ge=0, le=100_000_000)
    n_two_qubit_gates: int = Field(default=0, ge=0, le=100_000_000)
    depth: int = Field(default=1, ge=1, le=10_000_000)
    shots: int = Field(default=1024, ge=1, le=10_000_000)
    algorithm_family: Optional[str] = Field(None, max_length=256)
    urgency: Optional[str] = Field(None, max_length=256)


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


def _first_known(*values):
    """First value that exists. 0.0 counts: a perfect simulator is not missing data."""
    return next((v for v in values if v is not None), None)


def _eligible_qubits(q_rows: List[dict]) -> List[dict]:
    out = []
    for r in q_rows:
        if (r.get("status") or "").upper() == "QUARANTINED":
            continue
        if r.get("state") == "RED":
            continue
        out.append(r)
    return out


def _largest_group(qubits: List[int], edges: List[dict]) -> Optional[int]:
    """Size of the biggest set of these qubits joined by couplers; None without a coupling map."""
    if not edges:
        return None
    left = set(qubits)
    near: Dict[int, set] = {}
    for e in edges:
        near.setdefault(e["source_qubit"], set()).add(e["target_qubit"])
        near.setdefault(e["target_qubit"], set()).add(e["source_qubit"])
    best = 0
    while left:
        stack, size = [left.pop()], 0
        while stack:
            q = stack.pop()
            size += 1
            found = near.get(q, set()) & left
            left -= found
            stack.extend(found)
        best = max(best, size)
    return best


def _pick_layout(rows: List[dict], edges: List[dict], n: int) -> List[int]:
    """Lowest-error group of n qubits, connected on the coupling map when there is one."""
    cost = {
        r["qubit_index"]: (r.get("readout_error") or 0.0) + (r.get("gate_error_1q") or 0.0)
        for r in rows
    }
    ranked = sorted(cost, key=lambda q: (cost[q], q))
    near: Dict[int, set] = {}
    for e in edges:
        a, b = e["source_qubit"], e["target_qubit"]
        if a in cost and b in cost:
            near.setdefault(a, set()).add(b)
            near.setdefault(b, set()).add(a)
    if not near:
        return ranked[:n]
    best: List[int] = []
    for seed in ranked[:20]:
        group = [seed]
        frontier = set(near.get(seed, ()))
        while frontier and len(group) < n:
            nxt = min(frontier, key=lambda q: (cost[q], q))
            group.append(nxt)
            frontier |= near.get(nxt, set())
            frontier -= set(group)
        if len(group) == n and (not best or sum(map(cost.get, group)) < sum(map(cost.get, best))):
            best = group
    return best or ranked[:n]


def _esp_estimate(
    e1q: Optional[float],
    e2q: Optional[float],
    e_ro: Optional[float],
    n1: int,
    n2: int,
    shots: int,
    n_qubits: int = 1,
) -> Optional[float]:
    """Advisory product of (1-error). Shot count is not a success multiplier.

    Missing error rates stay missing. `shots` is accepted so callers keep a
    stable signature; it does not change the returned probability.
    """
    del shots
    if e1q is None or e2q is None or e_ro is None:
        return None
    base = (1.0 - float(e1q)) ** max(n1, 1) * (1.0 - float(e2q)) ** max(n2, 0) * (1.0 - float(e_ro)) ** max(n_qubits, 1)
    if not math.isfinite(base):
        return None
    return max(0.0, min(1.0, base))


def advise_placement(db: Session, body: PlacementRequest) -> Dict[str, Any]:
    hv = cached_health_vector(db)
    rankings: List[Dict[str, Any]] = []
    exclusions: List[Dict[str, Any]] = []
    meta = {b.backend_id: b for b in db.query(BackendModel).all()}
    edges_by: Dict[str, List[dict]] = {}
    for edge in db.query(ConnectivityEdgeModel).all():
        edges_by.setdefault(edge.backend_id, []).append(
            {"source_qubit": edge.source_qubit, "target_qubit": edge.target_qubit}
        )
    pending_by: Dict[str, Optional[int]] = {}
    latest_ids = [
        row[0]
        for row in db.query(func.max(BackendTelemetryModel.id))
        .group_by(BackendTelemetryModel.backend_id)
        .all()
        if row[0] is not None
    ]
    if latest_ids:
        for row in db.query(BackendTelemetryModel).filter(BackendTelemetryModel.id.in_(latest_ids)).all():
            pending_by[row.backend_id] = row.pending_jobs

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

        row = meta.get(bid)
        block = coupling_block_reason(
            n_qubits=body.n_qubits,
            n_two_qubit_gates=body.n_two_qubit_gates,
            qubit_count=row.qubit_count if row is not None else None,
            topology_type=row.topology_type if row is not None else None,
            edges=edges_by.get(bid, []),
        )
        if block:
            exclusions.append(
                {"backend_id": bid, "reason": "COUPLING_INELIGIBLE", "detail": block}
            )
            continue
        pending = pending_by.get(bid)

        e1q = _first_known(
            _median_gate_error(q_rows, "gate_error_1q"),
            _fidelity_to_error(q_rows, "F_1q"),
            backend.get("gate_error_1q"),
        )
        e2q = _first_known(
            _median_gate_error(q_rows, "gate_error_2q"),
            _fidelity_to_error(q_rows, "F_2q"),
            backend.get("gate_error_2q"),
        )
        e_ro = _first_known(_median_gate_error(q_rows, "readout_error"), backend.get("readout_error"))

        family = (body.algorithm_family or "").lower()
        if family in ("qaoa", "vqe") and e2q is not None and e2q > 0.03:
            reasons.append("HIGH_2Q_ERROR_FOR_VARIATIONAL")

        esp = _esp_estimate(e1q, e2q, e_ro, body.n_one_qubit_gates, body.n_two_qubit_gates, body.shots, body.n_qubits)
        confidence = backend.get("confidence") or "limited"
        if unknowns:
            confidence = "limited"

        rankings.append(
            {
                "backend_id": bid,
                "backend_name": backend.get("backend_name"),
                "provider_id": backend.get("provider_id"),
                "estimated_success_probability": None if esp is None else round(esp, 4),
                "errors": {"one_qubit": e1q, "two_qubit": e2q, "readout": e_ro},
                "shots_requested": body.shots,
                "eligible_qubit_count": len(eligible),
                "green_qubit_count": len(greens),
                "largest_healthy_group": _largest_group(
                    [q["qubit_index"] for q in greens], edges_by.get(bid, [])
                ),
                "pending_jobs": pending,
                "advisory_backend_state": backend.get("router"),
                "confidence": confidence,
                "cautions": reasons,
                "suggested_initial_layout": _pick_layout(
                    greens if len(greens) >= body.n_qubits else eligible,
                    edges_by.get(bid, []),
                    body.n_qubits,
                ),
            }
        )

    rankings.sort(
        key=lambda r: (
            r["estimated_success_probability"] is None,
            -(r["estimated_success_probability"] or 0),
            r["pending_jobs"] is None,
            r["pending_jobs"] if r["pending_jobs"] is not None else 0,
            -r["green_qubit_count"],
        )
    )

    return {
        "advisory": True,
        "label": "Deterministic placement advisor v1 (no ML)",
        "request": body.model_dump(),
        "ranked_backends": rankings,
        "exclusions": exclusions,
        "disclaimer": (
            "Advisory only. Shot count is recorded separately and does not raise the probability. "
            "Missing gate or readout errors are not filled with defaults."
        ),
    }