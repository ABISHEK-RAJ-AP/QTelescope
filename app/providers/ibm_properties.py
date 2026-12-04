"""Parse IBM backend properties using each field's unit and date.

Does not substitute the current time for a missing calibration date.
Does not multiply a value that is already in microseconds.
"""
from __future__ import annotations

from typing import Any, Dict, List, Optional

from app.core.unit_convert import to_gigahertz, to_megahertz, to_microseconds, to_nanoseconds


def _items_by_name(items: Any) -> Dict[str, Dict[str, Any]]:
    out: Dict[str, Dict[str, Any]] = {}
    if not isinstance(items, list):
        return out
    for item in items:
        if isinstance(item, dict) and item.get("name"):
            out[str(item["name"])] = item
    return out


def _date(item: Optional[Dict[str, Any]]) -> Optional[str]:
    if not item:
        return None
    raw = item.get("date")
    if raw is None:
        return None
    text = str(raw).strip()
    return text or None


def parse_ibm_backend_properties(props: Dict[str, Any]) -> Dict[str, Any]:
    cal = props.get("last_update_date")
    if cal is not None:
        cal = str(cal).strip() or None

    qubits: List[Dict[str, Any]] = []
    for idx, items in enumerate(props.get("qubits") or []):
        named = _items_by_name(items)
        extras: Dict[str, Any] = {}
        unknown: List[str] = []
        row: Dict[str, Any] = {"qubit_index": idx}

        for src, dest in (("T1", "t1"), ("T2", "t2")):
            item = named.get(src)
            if item is None or item.get("value") is None:
                continue
            converted = to_microseconds(item.get("value"), item.get("unit"))
            if converted is None:
                unknown.append(src)
            else:
                row[dest] = converted

        freq = named.get("frequency")
        if freq is not None and freq.get("value") is not None:
            ghz = to_gigahertz(freq.get("value"), freq.get("unit"))
            if ghz is None:
                unknown.append("frequency")
            else:
                row["frequency"] = ghz

        anh = named.get("anharmonicity")
        if anh is not None and anh.get("value") is not None:
            mhz = to_megahertz(anh.get("value"), anh.get("unit"))
            if mhz is None:
                unknown.append("anharmonicity")
                extras["anharmonicity_raw"] = anh.get("value")
                extras["anharmonicity_unit"] = anh.get("unit") or "unknown"
            else:
                extras["anharmonicity_mhz"] = mhz

        ro = named.get("readout_error")
        if ro is not None and ro.get("value") is not None:
            try:
                row["readout_error"] = float(ro["value"])
            except (TypeError, ValueError):
                unknown.append("readout_error")

        rlen = named.get("readout_length")
        if rlen is not None and rlen.get("value") is not None:
            ns = to_nanoseconds(rlen.get("value"), rlen.get("unit"))
            if ns is None:
                unknown.append("readout_length")
            else:
                extras["readout_length_ns"] = ns

        for src in ("prob_meas0_prep1", "prob_meas1_prep0"):
            item = named.get(src)
            if item is not None and item.get("value") is not None:
                try:
                    extras[src] = float(item["value"])
                except (TypeError, ValueError):
                    unknown.append(src)

        dates = {name: _date(item) for name, item in named.items() if _date(item)}
        if dates:
            extras["property_dates"] = dates
        if unknown:
            extras["unknown_unit_fields"] = unknown
        # IBM publishes a T2 property. Do not relabel it Ramsey or echo here.
        if "T2" in named:
            extras["t2_property"] = "T2"
        if extras:
            row["modality_metrics"] = extras

        measured = _date(named.get("T1")) or _date(named.get("T2")) or _date(named.get("frequency"))
        if measured:
            row["source_timestamp"] = measured

        if any(k in row for k in ("t1", "t2", "frequency", "readout_error")) or extras:
            qubits.append(row)

    gates: List[Dict[str, Any]] = []
    for g in props.get("gates") or []:
        if not isinstance(g, dict):
            continue
        params = _items_by_name(g.get("parameters"))
        gate: Dict[str, Any] = {
            "gate_name": g.get("name") or "gate",
            "qubits": g.get("qubits") or [],
        }
        err = params.get("gate_error")
        if err is not None and err.get("value") is not None:
            try:
                gate["error_rate"] = float(err["value"])
            except (TypeError, ValueError):
                pass
        length = params.get("gate_length")
        if length is not None and length.get("value") is not None:
            ns = to_nanoseconds(length.get("value"), length.get("unit"))
            if ns is not None:
                gate["gate_length"] = ns
            else:
                gate["gate_length_unit"] = length.get("unit") or "unknown"
        stamp = _date(length) or _date(err)
        if stamp:
            gate["source_timestamp"] = stamp
        gates.append(gate)

    return {
        "calibration_timestamp": cal,
        "qubits": qubits,
        "gates": gates,
        "general_properties": {"last_update": cal} if cal else {},
    }
