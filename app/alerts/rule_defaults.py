"""Default alert rule templates per backend (modality-aware T1/T2)."""
from __future__ import annotations

from typing import Any, Dict, List

from app.analytics.modality_thresholds import (
    modality_profile,
    normalize_modality,
    resolve_coherence_modality,
)

_SHARED = [
    {
        "metric_name": "READOUT_ERROR",
        "operator": ">",
        "threshold_value": 0.08,
        "severity": "WARNING",
        "enabled": True,
        "description": "Readout error above limit",
    },
    {
        "metric_name": "QUEUE_JOBS",
        "operator": ">",
        "threshold_value": 50.0,
        "severity": "WARNING",
        "enabled": True,
        "description": "Queue backlog above limit",
    },
    {
        "metric_name": "CALIBRATION_AGE",
        "operator": ">",
        "threshold_value": 24.0,
        "severity": "WARNING",
        "enabled": True,
        "description": "Calibration older than limit (hours)",
    },
    {
        "metric_name": "QUEUE_WAIT",
        "operator": ">",
        "threshold_value": 600.0,
        "severity": "WARNING",
        "enabled": False,
        "description": "Estimated wait above limit (seconds)",
    },
    {
        "metric_name": "GATE_ERROR_1Q",
        "operator": ">",
        "threshold_value": 0.01,
        "severity": "WARNING",
        "enabled": False,
        "description": "Single-qubit gate error above limit",
    },
    {
        "metric_name": "GATE_ERROR_2Q",
        "operator": ">",
        "threshold_value": 0.05,
        "severity": "WARNING",
        "enabled": False,
        "description": "Two-qubit gate error above limit",
    },
    {
        "metric_name": "FREQUENCY_DRIFT",
        "operator": ">",
        "threshold_value": 50.0,
        "severity": "WARNING",
        "enabled": False,
        "description": "Same-qubit frequency change versus earlier samples (MHz). Disabled until a history is stored.",
    },
]


def _superconducting_extras() -> List[Dict[str, Any]]:
    return [
        {
            "metric_name": "GATE_ERROR_CZ",
            "operator": ">",
            "threshold_value": 0.02,
            "severity": "WARNING",
            "enabled": True,
            "description": "Native 2Q (CZ) gate error above limit",
        },
        {
            "metric_name": "QUBIT_COHERENCE_MISSING",
            "operator": "<",
            "threshold_value": 1.0,
            "severity": "WARNING",
            "enabled": True,
            "description": "Qubit row missing both T1 and T2 (dead / absent telemetry)",
        },
        {
            "metric_name": "COUPLING_CZ_MISSING",
            "operator": "<",
            "threshold_value": 1.0,
            "severity": "WARNING",
            "enabled": True,
            "description": "Topology edge without CZ/native 2Q gate error telemetry",
        },
    ]


def default_rules_for_modality(modality: str | None) -> List[Dict[str, Any]]:
    prof = modality_profile(modality)
    mod = normalize_modality(modality)
    base: List[Dict[str, Any]] = []
    if prof is not None:
        base.extend(
            [
                {
                    "metric_name": "T1",
                    "operator": "<",
                    "threshold_value": float(prof["t1_crit_us"]),
                    "severity": "CRITICAL",
                    "enabled": True,
                    "description": f"{mod}: T1 below limit (µs)",
                },
                {
                    "metric_name": "T2",
                    "operator": "<",
                    "threshold_value": float(prof["t2_crit_us"]),
                    "severity": "CRITICAL",
                    "enabled": True,
                    "description": f"{mod}: T2 below limit (µs)",
                },
            ]
        )
    base.extend(_SHARED)
    if mod == "superconducting":
        base.extend(_superconducting_extras())
    return base


def rule_id_for(backend_id: str, metric_name: str) -> str:
    safe = backend_id.replace("/", "_").replace(" ", "_")
    return f"rule_{safe}_{metric_name.lower()}"


def default_rules_for_backend(
    backend_id: str,
    modality: str | None,
    backend_type: str | None = None,
) -> List[Dict[str, Any]]:
    mod = resolve_coherence_modality(modality, backend_type)
    out: List[Dict[str, Any]] = []
    for spec in default_rules_for_modality(mod):
        out.append(
            {
                "rule_id": rule_id_for(backend_id, spec["metric_name"]),
                "backend_id": backend_id,
                **spec,
            }
        )
    return out