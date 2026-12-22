"""Catalog of alertable metrics: scope, telemetry field, default operator, alert_type."""
from __future__ import annotations

from typing import Any, Dict, List, Optional

# Every vendor's native two-qubit gate. IBM Eagle uses ecr, IonQ uses ms.
NATIVE_2Q_GATE_NAMES = frozenset({"cz", "cx", "cnot", "iswap", "xx", "ecr", "ms", "rzz", "zz"})

ALLOWED_OPERATORS = frozenset({"<", "<=", ">", ">=", "=="})

# metric_name (upper) → evaluation spec
ALERT_METRIC_SPECS: Dict[str, Dict[str, Any]] = {
    "T1": {
        "label": "T1 coherence",
        "unit": "µs",
        "scope": "qubit",
        "field": "t1",
        "default_operator": "<",
        "direction": "low",
        "alert_type": "LOW_T1",
        "resource_type": "QUBIT",
    },
    "T2": {
        "label": "T2 dephasing",
        "unit": "µs",
        "scope": "qubit",
        "field": "t2",
        "default_operator": "<",
        "direction": "low",
        "alert_type": "LOW_T2",
        "resource_type": "QUBIT",
    },
    "READOUT_ERROR": {
        "label": "Readout error",
        "unit": "",
        "scope": "qubit",
        "field": "readout_error",
        "default_operator": ">",
        "direction": "high",
        "alert_type": "HIGH_READOUT",
        "resource_type": "QUBIT",
    },
    "FREQUENCY_DRIFT": {
        "label": "Same-qubit frequency change from earlier samples",
        "unit": "MHz",
        "scope": "qubit",
        "field": "frequency_drift_mhz",
        "default_operator": ">",
        "direction": "high",
        "alert_type": "HIGH_FREQUENCY_DRIFT",
        "resource_type": "QUBIT",
    },
    "GATE_ERROR_1Q": {
        "label": "Single-qubit gate error",
        "unit": "",
        "scope": "gate",
        "field": "gate_error",
        "gate_qubits": 1,
        "default_operator": ">",
        "direction": "high",
        "alert_type": "HIGH_GATE_1Q",
        "resource_type": "GATE",
    },
    "GATE_ERROR_2Q": {
        "label": "Two-qubit gate error",
        "unit": "",
        "scope": "gate",
        "field": "gate_error",
        "gate_qubits": 2,
        "default_operator": ">",
        "direction": "high",
        "alert_type": "HIGH_GATE_2Q",
        "resource_type": "GATE",
    },
    "GATE_ERROR_CZ": {
        "label": "CZ / native 2Q gate error",
        "unit": "",
        "scope": "gate",
        "field": "gate_error",
        "gate_qubits": 2,
        "gate_names": NATIVE_2Q_GATE_NAMES,
        "default_operator": ">",
        "direction": "high",
        "alert_type": "HIGH_GATE_CZ",
        "resource_type": "GATE",
    },
    "COUPLING_CZ_MISSING": {
        "label": "Missing native 2Q gate error on coupling edge",
        "unit": "",
        "scope": "edge",
        "field": "coupling_cz_present",
        "gate_names": NATIVE_2Q_GATE_NAMES,
        "default_operator": "<",
        "direction": "low",
        "alert_type": "DEAD_COUPLING_EDGE",
        "resource_type": "EDGE",
    },
    "QUBIT_COHERENCE_MISSING": {
        "label": "Qubit missing T1 and T2 telemetry",
        "unit": "",
        "scope": "qubit",
        "field": "coherence_present",
        "default_operator": "<",
        "direction": "low",
        "alert_type": "DEAD_QUBIT_TELEMETRY",
        "resource_type": "QUBIT",
    },
    "QUEUE_JOBS": {
        "label": "Pending queue depth",
        "unit": "jobs",
        "scope": "backend",
        "field": "pending_jobs",
        "default_operator": ">",
        "direction": "high",
        "alert_type": "HIGH_QUEUE",
        "resource_type": "QUEUE",
    },
    "QUEUE_WAIT": {
        "label": "Estimated queue wait",
        "unit": "s",
        "scope": "backend",
        "field": "estimated_wait_s",
        "default_operator": ">",
        "direction": "high",
        "alert_type": "HIGH_QUEUE_WAIT",
        "resource_type": "QUEUE",
    },
    "CALIBRATION_AGE": {
        "label": "Calibration age",
        "unit": "h",
        "scope": "backend",
        "field": "calibration_age_hours",
        "default_operator": ">",
        "direction": "high",
        "alert_type": "STALE_CALIBRATION",
        "resource_type": "CALIBRATION",
    },
}


def list_alert_metrics() -> List[Dict[str, Any]]:
    out = []
    for mid, spec in ALERT_METRIC_SPECS.items():
        out.append(
            {
                "metric_name": mid,
                "label": spec["label"],
                "unit": spec.get("unit", ""),
                "scope": spec["scope"],
                "default_operator": spec["default_operator"],
                "direction": spec.get("direction", "high"),
                "allowed_operators": sorted(ALLOWED_OPERATORS),
            }
        )
    return sorted(out, key=lambda r: r["metric_name"])


def get_spec(metric_name: str) -> Optional[Dict[str, Any]]:
    return ALERT_METRIC_SPECS.get((metric_name or "").strip().upper())


def validate_rule_metric(metric_name: str, operator: str) -> Optional[str]:
    spec = get_spec(metric_name)
    if not spec:
        known = ", ".join(sorted(ALERT_METRIC_SPECS.keys()))
        return f"Unknown metric '{metric_name}'. Supported: {known}"
    op = (operator or "").strip()
    if op not in ALLOWED_OPERATORS:
        return f"Operator must be one of {', '.join(sorted(ALLOWED_OPERATORS))}"
    return None