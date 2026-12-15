"""Single timezone-aware UTC clock helper shared across the backend."""
from __future__ import annotations

from datetime import datetime, timezone


def utcnow() -> datetime:
    return datetime.now(timezone.utc)
