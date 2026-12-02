"""Physics / data-quality flags on calibration-shaped telemetry."""
from __future__ import annotations

from typing import List, Optional


def coherence_sanity_flags(
    t1_us: Optional[float],
    t2_us: Optional[float],
) -> List[str]:
    """T2 ≤ 2·T1 holds for Markovian decoherence models; violation ⇒ clamp or stale feed."""
    flags: List[str] = []
    if t1_us is None or t2_us is None:
        return flags
    if t1_us <= 0:
        flags.append("T1_NON_POSITIVE")
        return flags
    if t2_us > 2.0 * t1_us + 1e-6:
        flags.append("T2_EXCEEDS_2T1")
    return flags