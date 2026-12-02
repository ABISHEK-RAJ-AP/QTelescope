"""Persist per-provider collector run outcomes (JSON file until DB model in S1.2)."""
from __future__ import annotations

import json
import os
import threading
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

_LOCK = threading.RLock()
_DEFAULT_PATH = os.path.join(
    os.path.dirname(os.path.dirname(os.path.dirname(__file__))),
    "data",
    "collector_health.json",
)


def _path() -> str:
    return os.environ.get("COLLECTOR_HEALTH_PATH", _DEFAULT_PATH)


def _ensure_dir():
    os.makedirs(os.path.dirname(_path()) or ".", exist_ok=True)


def load_all() -> Dict[str, Any]:
    with _LOCK:
        p = _path()
        if not os.path.isfile(p):
            return {"providers": {}, "updated_at": None}
        try:
            with open(p, "r", encoding="utf-8") as f:
                return json.load(f)
        except (json.JSONDecodeError, OSError):
            return {"providers": {}, "updated_at": None}


def record_provider_run(
    provider_id: str,
    *,
    status: str,
    duration_ms: float,
    backends_detected: int = 0,
    lineage: Optional[str] = None,
    error: Optional[str] = None,
    backend_names: Optional[List[str]] = None,
    trigger_type: Optional[str] = None,
    collection_stats: Optional[dict] = None,
) -> None:
    from app.core.app_structured_log import emit_app_log
    from app.core.log_context import collector_trigger_ctx
    from app.services.collector_executions import append_execution
    from app.services.ingestion_quality import record_quality

    trig = trigger_type or collector_trigger_ctx.get() or "scheduled"
    append_execution(
        provider_id,
        status=status,
        duration_ms=duration_ms,
        backends_detected=backends_detected,
        lineage=lineage,
        error=error,
        backend_names=backend_names,
        trigger_type=trig,
    )
    emit_app_log(
        severity="ERROR" if status not in ("OK",) else "INFO",
        service="qtelescope",
        component="collector",
        message=f"Collector run {status} for {provider_id}",
        event_code="collector.run_finished",
        provider_id=provider_id,
        context={
            "duration_ms": duration_ms,
            "backends_detected": backends_detected,
            "trigger_type": trig,
            "error": error,
        },
    )
    record_quality(
        provider_id,
        status=status,
        backends_detected=backends_detected,
        duration_ms=duration_ms,
        lineage=lineage,
        error=error,
        collection_stats=collection_stats,
    )
    now = datetime.now(timezone.utc).isoformat()
    with _LOCK:
        _ensure_dir()
        data = load_all()
        providers = data.setdefault("providers", {})
        providers[provider_id] = {
            "provider_id": provider_id,
            "status": status,
            "duration_ms": round(duration_ms, 2),
            "backends_detected": backends_detected,
            "lineage": lineage,
            "error": error,
            "backend_names": backend_names or [],
            "last_run_at": now,
            "last_success_at": now if status == "OK" else providers.get(provider_id, {}).get("last_success_at"),
        }
        data["updated_at"] = now
        with open(_path(), "w", encoding="utf-8") as f:
            json.dump(data, f, indent=2)


def list_provider_health() -> List[Dict[str, Any]]:
    data = load_all()
    return list(data.get("providers", {}).values())


def scope_providers_for_fleet(
    providers: List[Dict[str, Any]],
    *,
    mock_enabled: bool,
    fleet_provider_ids: Optional[List[str]] = None,
) -> List[Dict[str, Any]]:
    """Live mode: only providers with fleet rows or a recent successful detection (not the full demo ledger)."""
    if mock_enabled:
        return providers
    fleet = {p for p in (fleet_provider_ids or []) if p}
    if not fleet and not providers:
        return []
    scoped = [
        p
        for p in providers
        if (p.get("backends_detected") or 0) > 0 or p.get("provider_id") in fleet
    ]
    if scoped:
        return scoped
    if fleet:
        return [p for p in providers if p.get("provider_id") in fleet]
    return []
