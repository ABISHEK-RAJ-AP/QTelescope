"""Explainable health — factor narratives from health vector v2 outputs."""
from __future__ import annotations

from collections import Counter
from typing import Any, Dict, List, Optional

from app.analytics.health_vector import (
    C_EXEC_MIN,
    DELTA_TH,
    ETA_CAP,
    ETA_GREEN,
    ETA_YELLOW,
    T1_CRIT_US,
)


def _component_notes(
    vec: Dict[str, Any], *, t1_crit: Optional[float], t_gate_us: Optional[float]
) -> List[Dict[str, Any]]:
    rows: List[Dict[str, Any]] = []
    t1 = vec.get("t1")
    t2 = vec.get("t2")
    if t1 is None:
        st = "MISSING"
        note = "No usable T1 sample — router cannot go GREEN."
    elif t1_crit is None:
        st = "UNASSESSED"
        note = "No validated T1 routing threshold for this modality."
    else:
        st = "OK" if float(t1) >= t1_crit else "BREACH"
        note = f"Routing threshold: {t1_crit:g} µs."
    rows.append({"id": "t1", "label": "T1 coherence", "status": st, "value": t1, "unit": "µs", "note": note})
    rows.append(
        {
            "id": "t2",
            "label": "T2 coherence",
            "status": "INPUT" if t2 is not None else "MISSING",
            "value": t2,
            "unit": "µs",
            "note": (
                "Input to F_limit, not a standalone routing threshold."
                if t2 is not None else "No usable T2 in the current sample."
            ),
        }
    )

    fl = vec.get("F_limit")
    if fl is not None:
        note = "Computed from T1, T2 and measured gate duration."
    else:
        inputs = (("T1", t1), ("T2", t2), ("measured gate duration", t_gate_us))
        missing = [label for label, value in inputs if value is None]
        note = f"Missing: {', '.join(missing)}." if missing else "No usable fidelity limit from the available inputs."
    rows.append(
        {
            "id": "F_limit",
            "label": "F_limit",
            "status": "OK" if fl is not None else "MISSING",
            "value": fl,
            "note": note,
        }
    )

    eta = vec.get("eta_cal")
    if eta is None:
        rows.append({"id": "eta_cal", "label": "η_cal", "status": "MISSING", "note": "Needs gate error + F_limit"})
    else:
        st = "OK" if eta <= ETA_GREEN else ("WARN" if eta <= ETA_YELLOW else "BREACH")
        rows.append(
            {
                "id": "eta_cal",
                "label": "η_cal",
                "status": st,
                "value": eta,
                "note": (
                    f"Green path requires ≤ {ETA_GREEN}; > {ETA_YELLOW} recommends recalibration."
                    + (f" Ratio capped at {ETA_CAP:g}." if eta >= ETA_CAP else "")
                ),
            }
        )

    delta = vec.get("delta_cal")
    d_status = vec.get("delta_cal_status")
    if delta is None:
        note = "Needs more T1 history." if d_status == "insufficient_history" else "No usable T1 drift baseline."
        rows.append({"id": "delta_cal", "label": "δ_cal", "status": "MISSING", "note": note})
    else:
        st = "OK" if delta <= DELTA_TH else "BREACH"
        rows.append(
            {
                "id": "delta_cal",
                "label": "δ_cal drift",
                "status": st,
                "value": delta,
                "note": f"RECALIBRATE hint if > {DELTA_TH}",
            }
        )

    cex = vec.get("C_exec")
    if cex is None:
        inputs = (
            ("T1", t1), ("1Q gate error", vec.get("gate_error_1q")), ("2Q gate error", vec.get("gate_error_2q")),
            ("aggregate readout error", vec.get("readout_error")), ("measured gate duration", t_gate_us),
        )
        missing = [label for label, value in inputs if value is None]
        note = f"Missing: {', '.join(missing)}." if missing else "No usable execution score from the available inputs."
        rows.append({"id": "C_exec", "label": "C_exec", "status": "MISSING", "note": note})
    else:
        st = "OK" if cex >= C_EXEC_MIN else "WARN"
        rows.append(
            {
                "id": "C_exec",
                "label": "C_exec",
                "status": st,
                "value": cex,
                "note": f"GREEN path needs C_exec ≥ {C_EXEC_MIN}",
            }
        )

    conf = vec.get("confidence") or "none"
    rows.append(
        {
            "id": "confidence",
            "label": "Confidence",
            "status": "OK" if conf == "high" else "LIMITED",
            "value": conf,
            "note": "; ".join(vec.get("missing_components") or []) or "All components present",
        }
    )
    return rows


def explain_qubit(
    vec: Dict[str, Any], *, t1_crit: Optional[float] = T1_CRIT_US, t_gate_us: Optional[float] = None
) -> Dict[str, Any]:
    reasons = list(vec.get("reasons") or [])
    return {
        "qubit_index": vec.get("qubit_index"),
        "router_state": vec.get("state"),
        "recommended_action": vec.get("action"),
        "action_scope": vec.get("action_scope", "advisory"),
        "summary": reasons[0] if reasons else f"Router {vec.get('state')} with no explicit rule hit.",
        "reasons": reasons,
        "components": _component_notes(vec, t1_crit=t1_crit, t_gate_us=t_gate_us),
        "missing_components": vec.get("missing_components") or [],
    }


def explain_backend(backend_row: Dict[str, Any], *, t1_crit: Optional[float] = T1_CRIT_US) -> Dict[str, Any]:
    qubits = backend_row.get("qubits") or []
    reason_counts: Counter = Counter()
    for q in qubits:
        for r in q.get("reasons") or []:
            reason_counts[r] += 1

    dominant = [{"reason": r, "qubit_count": c} for r, c in reason_counts.most_common(5)]
    flagged = [
        explain_qubit(q, t1_crit=t1_crit, t_gate_us=backend_row.get("t_gate_us"))
        for q in qubits if q.get("state") != "GREEN"
    ]

    narrative_parts = [
        f"Backend router {backend_row.get('router')} → {backend_row.get('recommended_action')} "
        f"(confidence {backend_row.get('confidence')})."
    ]
    if dominant:
        narrative_parts.append(f"Top driver: {dominant[0]['reason']} ({dominant[0]['qubit_count']} qubits).")
    else:
        narrative_parts.append("No qubit-level rule breaches on flagged set.")

    return {
        "backend_id": backend_row.get("backend_id"),
        "backend_name": backend_row.get("backend_name"),
        "router_state": backend_row.get("router"),
        "recommended_action": backend_row.get("recommended_action"),
        "confidence": backend_row.get("confidence"),
        "counts": backend_row.get("counts"),
        "vector_means": backend_row.get("vector"),
        "dominant_reasons": dominant,
        "narrative": " ".join(narrative_parts),
        "flagged_qubit_explanations": flagged[:20],
        "methodology": "Rule-based health vector v2 — not vendor calibration certification.",
    }
