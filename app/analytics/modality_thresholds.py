"""Modality-aware coherence floors for routing and alerts.

Superconducting QPUs use microsecond-scale T1; trapped ions use millisecond–second scale.
A single 40 µs T1_crit would mis-label healthy ion qubits as CRITICAL.
"""
from __future__ import annotations

from typing import Any, Dict, Optional

# Reference defaults (µs). Superconducting aligns with seeded rule_t1 (40) / rule_t2 (30).
_MODALITY: Dict[str, Dict[str, float]] = {
    "superconducting": {"t1_crit_us": 40.0, "t2_crit_us": 30.0, "t1_warn_us": 50.0},
    "trapped_ion": {"t1_crit_us": 500_000.0, "t2_crit_us": 200_000.0, "t1_warn_us": 1_000_000.0},
    "neutral_atom": {"t1_crit_us": 50_000.0, "t2_crit_us": 25_000.0, "t1_warn_us": 80_000.0},
}

_ALIASES = {
    "trapped-ion": "trapped_ion",
    "trappedion": "trapped_ion",
    "neutral-atom": "neutral_atom",
    "neutralatom": "neutral_atom",
    "hpc_simulator": "simulator",
    "quantum_simulator": "simulator",
}


def normalize_modality(modality: Optional[str]) -> str:
    raw = (modality or "").strip().lower().replace(" ", "_").replace("-", "_")
    if not raw:
        return "unknown"
    return _ALIASES.get(raw, raw)


def resolve_coherence_modality(
    qpu_modality: Optional[str],
    backend_type: Optional[str] = None,
) -> str:
    """Health and coherence alerts use simulator floors when backend_type is simulator."""
    bt = (backend_type or "").strip().lower()
    if bt in ("simulator", "simulation"):
        return "simulator"
    return normalize_modality(qpu_modality)


def modality_profile(modality: Optional[str]) -> Optional[Dict[str, float]]:
    """None means no validated coherence floor. Do not borrow superconducting."""
    key = normalize_modality(modality)
    if key == "simulator":
        return None
    prof = _MODALITY.get(key)
    if prof is None:
        return None
    return dict(prof)


def t1_crit_us(modality: Optional[str], global_superconducting_rule: Optional[float] = None) -> Optional[float]:
    """Health router T1 floor. DB rule_t1 applies to superconducting only."""
    if normalize_modality(modality) == "superconducting" and global_superconducting_rule is not None:
        return float(global_superconducting_rule)
    prof = modality_profile(modality)
    if prof is None:
        return None
    return prof["t1_crit_us"]


def t2_crit_us(modality: Optional[str], global_rule: Optional[float] = None) -> Optional[float]:
    if normalize_modality(modality) == "superconducting" and global_rule is not None:
        return float(global_rule)
    prof = modality_profile(modality)
    if prof is None:
        return None
    return prof["t2_crit_us"]


def threshold_summary(modality: Optional[str]) -> Dict[str, Any]:
    key = normalize_modality(modality)
    prof = modality_profile(modality)
    if prof is None:
        return {
            "modality": key,
            "classified": False,
            "t1_crit_us": None,
            "t2_crit_us": None,
            "t1_warn_us": None,
            "scope": "unclassified",
        }
    return {
        "modality": key,
        "classified": True,
        "t1_crit_us": prof["t1_crit_us"],
        "t2_crit_us": prof["t2_crit_us"],
        "t1_warn_us": prof["t1_warn_us"],
        "scope": "modality_default",
    }


if __name__ == "__main__":
    assert t1_crit_us("trapped_ion", 40.0) > 10_000
    assert t1_crit_us("superconducting", 40.0) == 40.0
    assert t1_crit_us(None, 40.0) is None
    assert t1_crit_us("on_prem", 40.0) is None
    assert modality_profile("simulator") is None
    print("modality_thresholds self-check ok")