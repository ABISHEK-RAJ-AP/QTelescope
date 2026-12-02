"""Vendor payload paths → TeleScope metrics (hand-maintained; verify with scripts/audit_provider_field_mapping.py)."""
from __future__ import annotations

from typing import Any, Dict, List, Optional, Set, Tuple

# metric_id values shown in operator UI (registry metrics + explorer paths)
UI_DISPLAYED_METRICS: Set[str] = {
    "t1_us",
    "t2_us",
    "t2_echo_us",
    "readout_error",
    "frequency_ghz",
    "gate_error_1q",
    "gate_error_2q",
    "gate_duration_ns",
    "queue_pending",
    "queue_wait_s",
    "calibration_timestamp",
    "topology_edges",
    "job_status",
}

# Stored under qubit modality_metrics but not separate registry columns yet
UI_EXTENDED_QUBIT_FIELDS: Set[str] = {
    "prob_meas0_prep1",
    "prob_meas1_prep0",
    "readout_fidelity",
    "gate_fidelity_1q",
    "anharmonicity",
    "readout_length",
}

# provider_id → metric_id → vendor raw path(s)
METRIC_VENDOR_PATHS: Dict[str, Dict[str, List[str]]] = {
    "ibm_quantum": {
        "t1_us": ["backend.properties.qubits[].t1"],
        "t2_us": ["backend.properties.qubits[].t2"],
        "t2_echo_us": ["backend.properties.qubits[].t2_echo"],
        "readout_error": ["backend.properties.qubits[].readout_error"],
        "frequency_ghz": ["backend.properties.qubits[].frequency"],
        "gate_error_1q": ["backend.properties.gates[].error_rate (1Q)"],
        "gate_error_2q": ["backend.properties.gates[].error_rate (2Q)"],
        "gate_duration_ns": ["backend.properties.gates[].gate_length"],
        "queue_pending": ["queue_info()"],
        "topology_edges": ["coupling_map"],
    },
    "rigetti_quantum": {
        "t1_us": ["isa.benchmarks[].sites[].characteristics[name=T1]"],
        "t2_us": ["isa.benchmarks[].sites[].characteristics[name=T2]"],
        "readout_error": ["isa.instructions[].sites[].characteristics[name=fRO]"],
        "gate_error_1q": ["isa.benchmarks[].sites[].characteristics[name=fRB]"],
        "gate_error_2q": ["isa.instructions[].sites[].characteristics[name=fCZ|f2q|fidelity]"],
        "topology_edges": ["isa.architecture.edges[]"],
    },
    "ionq_quantum": {
        "t1_us": ["characterization.qubits[].T1 (when API returns device props)"],
        "readout_error": ["characterization.SPAM"],
        "gate_error_1q": ["characterization.avg_1q_gate_error"],
        "gate_error_2q": ["characterization.avg_2q_gate_error"],
        "queue_pending": ["jobs queue metadata when keyed"],
    },
    "cdac_quantum": {
        "t1_us": ["onprem ingest qubits[].t1"],
        "topology_edges": ["onprem ingest edges[]"],
    },
}

# Exposed in vendor/mock payloads but not mapped to a registry metric_id
UNMAPPED_VENDOR_PATHS: Dict[str, List[Dict[str, str]]] = {
    "ibm_quantum": [
        {"path": "qubits[].prob_meas0_prep1", "note": "Stored in modality_metrics; no registry metric"},
        {"path": "qubits[].prob_meas1_prep0", "note": "Stored in modality_metrics; no registry metric"},
        {"path": "qubits[].anharmonicity", "note": "Adapter maps; not in coverage registry"},
        {"path": "qubits[].readout_length", "note": "Adapter maps; not in coverage registry"},
    ],
    "rigetti_quantum": [
        {"path": "benchmarks[].sites[].characteristics[].error", "note": "Uncertainty on T1/T2; partial use"},
        {"path": "qubits[].modality_metrics.gate_fidelity_1q", "note": "UI uses aggregated gate_error_1q row"},
    ],
    "ionq_quantum": [
        {"path": "jobs[].cost", "note": "Not persisted on job_records"},
        {"path": "jobs[].transpiled depth", "note": "Not persisted on job_records"},
    ],
}


def vendor_paths_for_metric(provider_id: str, metric_id: str) -> List[str]:
    return list(METRIC_VENDOR_PATHS.get(provider_id, {}).get(metric_id, []))


def pipeline_stage(
    *,
    provider_id: str,
    metric_id: str,
    observed: bool,
) -> str:
    """
    Coverage v2 honesty ladder (orthogonal to freshness state).

    not_exposed_by_vendor | exposed_not_ingested | ingested_not_displayed | displayed
    """
    from app.metrics.capabilities import metrics_for_provider

    if metric_id not in metrics_for_provider(provider_id):
        return "not_exposed_by_vendor"
    if observed:
        if metric_id in UI_DISPLAYED_METRICS:
            return "displayed"
        return "ingested_not_displayed"
    return "exposed_not_ingested"


def field_audit_rows() -> List[Dict[str, Any]]:
    """Static manifest rows for API export (live path inventory is script-driven)."""
    rows: List[Dict[str, Any]] = []
    for provider_id, by_metric in METRIC_VENDOR_PATHS.items():
        for metric_id, paths in by_metric.items():
            for raw_path in paths:
                rows.append(
                    {
                        "provider_id": provider_id,
                        "raw_path": raw_path,
                        "mapped_to": metric_id,
                        "shown_in_ui": metric_id in UI_DISPLAYED_METRICS,
                        "source": "manifest",
                    }
                )
    for provider_id, unmapped in UNMAPPED_VENDOR_PATHS.items():
        for item in unmapped:
            rows.append(
                {
                    "provider_id": provider_id,
                    "raw_path": item["path"],
                    "mapped_to": None,
                    "shown_in_ui": False,
                    "note": item.get("note"),
                    "source": "manifest",
                }
            )
    return rows