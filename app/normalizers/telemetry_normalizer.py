import datetime
from typing import Dict, Any, Tuple

def utcnow():
    return datetime.datetime.now(datetime.timezone.utc)

class TelemetryNormalizer:
    """
    Converts raw multi-hardware provider telemetry into standardized internal entities.
    Handles superconducting transmon, trapped-ion, neutral atom, and simulation modalities.
    """
    @staticmethod
    def normalize_backend_status(
        raw_status: Dict[str, Any],
        provider_id: str = "ibm_quantum",
        lineage: str = "live",
    ) -> Dict[str, Any]:
        from app.core.provenance import format_telemetry_source

        coll_time = utcnow()
        _ONLINE_OPS = frozenset({"ONLINE", "UP", "AVAILABLE", "IDLE", "BUSY"})
        if "operational" in raw_status:
            operational = bool(raw_status["operational"])
            quality = "VALID"
        elif raw_status.get("operational_status"):
            op = str(raw_status["operational_status"]).strip().upper()
            operational = op in _ONLINE_OPS
            quality = "VALID"
        else:
            operational = False
            quality = "PARTIAL_MISSING"

        if quality == "VALID" and not operational:
            quality = "DEGRADED"

        return {
            "backend_id": str(raw_status.get("backend_id", "unknown")),
            "operational": bool(operational),
            "pending_jobs": int(raw_status["pending_jobs"]) if raw_status.get("pending_jobs") is not None else None,
            "estimated_wait_time": float(raw_status["estimated_wait_time"]) if raw_status.get("estimated_wait_time") is not None else None,
            "telemetry_source": format_telemetry_source(lineage, provider_id),
            "data_quality": quality,
            "timestamp": coll_time
        }

    @staticmethod
    def normalize_qubit_metric(qubit_raw: Dict[str, Any], backend_id: str) -> Dict[str, Any]:
        coll_time = utcnow()
        from app.core.metric_bounds import (
            clamp_positive_time_us,
            clamp_probability,
            had_invalid_range,
        )

        t1_raw = qubit_raw.get("t1")
        t2_raw = qubit_raw.get("t2")
        ro_raw = qubit_raw.get("readout_error")
        t1 = clamp_positive_time_us(t1_raw) if t1_raw is not None else None
        t2 = clamp_positive_time_us(t2_raw) if t2_raw is not None else None
        readout = clamp_probability(ro_raw) if ro_raw is not None else None

        quality = "VALID"
        if t1 is None or t2 is None or readout is None:
            quality = "PARTIAL_MISSING"
        elif (
            had_invalid_range(t1_raw, t1)
            or had_invalid_range(t2_raw, t2)
            or had_invalid_range(ro_raw, readout)
        ):
            quality = "CLAMPED_RANGE"

        modality_metrics = dict(qubit_raw.get("modality_extras") or qubit_raw.get("modality_metrics") or {})
        if "anharmonicity_mhz" in qubit_raw and qubit_raw.get("anharmonicity_mhz") is not None:
            modality_metrics["anharmonicity_mhz"] = qubit_raw["anharmonicity_mhz"]
        elif "anharmonicity" in qubit_raw and "anharmonicity_mhz" not in modality_metrics:
            # No unit: do not rename the raw number to MHz.
            modality_metrics["anharmonicity_raw"] = qubit_raw["anharmonicity"]
            modality_metrics["anharmonicity_unit"] = qubit_raw.get("anharmonicity_unit") or "unknown"
        if "prob_meas0_prep1" in qubit_raw and "prob_meas0_prep1" not in modality_metrics:
            modality_metrics["prob_meas0_prep1"] = clamp_probability(qubit_raw["prob_meas0_prep1"])
        if "prob_meas1_prep0" in qubit_raw and "prob_meas1_prep0" not in modality_metrics:
            modality_metrics["prob_meas1_prep0"] = clamp_probability(qubit_raw["prob_meas1_prep0"])

        return {
            "backend_id": backend_id,
            "qubit_index": int(qubit_raw.get("qubit_index", 0)),
            "t1": float(t1) if t1 is not None else None,
            "t2": float(t2) if t2 is not None else None,
            "frequency": float(qubit_raw["frequency"]) if qubit_raw.get("frequency") is not None else None,
            "readout_error": float(readout) if readout is not None else None,
            "modality_metrics": modality_metrics if modality_metrics else None,
            "source_timestamp": qubit_raw.get("source_timestamp"),
            "timestamp": coll_time,
            "data_quality": "TIMESTAMP_UNKNOWN" if qubit_raw.get("source_timestamp") is None and quality == "VALID" else quality,
        }

    @staticmethod
    def normalize_gate_metric(gate_raw: Dict[str, Any], backend_id: str) -> Dict[str, Any]:
        coll_time = utcnow()
        from app.core.metric_bounds import (
            clamp_gate_duration_ns,
            clamp_probability,
            had_invalid_range,
        )

        ge_raw = gate_raw.get("gate_error")
        if ge_raw is None:
            ge_raw = gate_raw.get("error_rate")
        if ge_raw is None and gate_raw.get("gate_fidelity") is not None:
            ge_raw = max(0.0, 1.0 - float(gate_raw["gate_fidelity"]))
        dur_raw = gate_raw.get("gate_duration")
        if dur_raw is None:
            dur_raw = gate_raw.get("gate_length")
        ge = clamp_probability(ge_raw) if ge_raw is not None else None
        dur = clamp_gate_duration_ns(dur_raw) if dur_raw is not None else None
        quality = "VALID"
        if ge_raw is not None and had_invalid_range(ge_raw, ge):
            quality = "CLAMPED_RANGE"
        if dur_raw is not None and had_invalid_range(dur_raw, dur):
            quality = "CLAMPED_RANGE"
        return {
            "backend_id": backend_id,
            "gate_name": str(gate_raw.get("gate_name", "unknown")),
            "qubits": list(gate_raw.get("qubits", [])),
            "gate_error": ge,
            "gate_duration": dur,
            "source_timestamp": gate_raw.get("source_timestamp"),
            "timestamp": coll_time,
            "data_quality": "TIMESTAMP_UNKNOWN" if gate_raw.get("source_timestamp") is None and quality == "VALID" else quality,
        }
