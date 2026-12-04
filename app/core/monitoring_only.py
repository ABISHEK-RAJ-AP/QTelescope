"""Bengaluru / ops acceptance: monitoring surfaces only — no compile, sim, or dispatch."""
from __future__ import annotations

from fastapi import HTTPException

from app.core.env_profile import env_flag_prod_default_true


def monitoring_only_enabled() -> bool:
    """True when execution/development APIs must be disabled (default ON in production)."""
    return env_flag_prod_default_true("QTELESCOPE_MONITORING_ONLY")


def reject_if_monitoring_only() -> None:
    if monitoring_only_enabled():
        raise HTTPException(
            status_code=403,
            detail=(
                "Execution, compilation, simulation, and dispatch are disabled "
                "(QTELESCOPE_MONITORING_ONLY). Use monitoring and evidence APIs only."
            ),
        )