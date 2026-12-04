"""Explicit unit conversion. Unknown units return None. No magnitude guessing."""
from __future__ import annotations

import math
from typing import Optional

_US = {
    "us": 1.0,
    "µs": 1.0,
    "μs": 1.0,
    "usec": 1.0,
    "microsecond": 1.0,
    "microseconds": 1.0,
    "ns": 1e-3,
    "nsec": 1e-3,
    "nanosecond": 1e-3,
    "nanoseconds": 1e-3,
    "ms": 1e3,
    "msec": 1e3,
    "millisecond": 1e3,
    "milliseconds": 1e3,
    "s": 1e6,
    "sec": 1e6,
    "second": 1e6,
    "seconds": 1e6,
    "ps": 1e-6,
    "picosecond": 1e-6,
    "picoseconds": 1e-6,
}
_NS = {
    "ns": 1.0,
    "nsec": 1.0,
    "nanosecond": 1.0,
    "nanoseconds": 1.0,
    "us": 1e3,
    "µs": 1e3,
    "μs": 1e3,
    "usec": 1e3,
    "microsecond": 1e3,
    "microseconds": 1e3,
    "ms": 1e6,
    "msec": 1e6,
    "s": 1e9,
    "sec": 1e9,
    "second": 1e9,
    "seconds": 1e9,
    "ps": 1e-3,
}
_GHZ = {"ghz": 1.0, "mhz": 1e-3, "khz": 1e-6, "hz": 1e-9}
_MHZ = {"mhz": 1.0, "ghz": 1e3, "khz": 1e-3, "hz": 1e-6}


def _unit_key(unit: object) -> Optional[str]:
    if unit is None:
        return None
    key = str(unit).strip().lower().replace(" ", "")
    return key or None


def _scaled(value: object, unit: object, table: dict, *, allow_negative: bool) -> Optional[float]:
    if value is None or _unit_key(unit) not in table:
        return None
    try:
        x = float(value)
    except (TypeError, ValueError):
        return None
    if not math.isfinite(x):
        return None
    if x < 0 and not allow_negative:
        return None
    return x * table[_unit_key(unit)]


def to_microseconds(value: object, unit: object) -> Optional[float]:
    return _scaled(value, unit, _US, allow_negative=False)


def to_nanoseconds(value: object, unit: object) -> Optional[float]:
    return _scaled(value, unit, _NS, allow_negative=False)


def to_gigahertz(value: object, unit: object) -> Optional[float]:
    return _scaled(value, unit, _GHZ, allow_negative=True)


def to_megahertz(value: object, unit: object) -> Optional[float]:
    return _scaled(value, unit, _MHZ, allow_negative=True)
