"""Read-only connection check for the Rigetti QCS source (public cloud or the on-prem deployment).

Only GETs the base URL the server is already configured with (RIGETTI_QCS_API_BASE); the caller cannot
supply a URL, so this cannot be pointed at other hosts. Nothing is submitted, calibrated or changed.
"""
import time
from urllib.parse import urlparse

from fastapi import APIRouter, Depends

from app.core.rbac import require_operator
from app.providers.rigetti_adapter import QCS_API_BASE, RigettiProviderAdapter

router = APIRouter(prefix="/providers/rigetti", tags=["Provider connections"])

NOT_PROVIDED = ["queue depth", "job history", "reservations (need an authenticated QCS account)"]


def run_probe(adapter: RigettiProviderAdapter) -> dict:
    started = time.monotonic()
    listing = adapter._http_json(f"{adapter.QCS_API_BASE}/quantumProcessors", timeout=15)
    latency_ms = round((time.monotonic() - started) * 1000)
    processors = []
    if listing:
        for item in listing.get("quantumProcessors") or []:
            pid = item.get("id") if isinstance(item, dict) else None
            if not pid:
                continue
            isa = adapter._fetch_instruction_set_architecture(pid)
            nodes = (isa or {}).get("architecture", {}).get("nodes") or []
            edges = (isa or {}).get("architecture", {}).get("edges") or []
            processors.append({
                "processor_id": pid,
                "isa_retrieved": bool(isa),
                "qubits": len(nodes) if isa else None,
                "couplers": len(edges) if isa else None,
            })
    return {
        "source_host": urlparse(adapter.QCS_API_BASE).netloc,
        "reachable": listing is not None,
        "latency_ms": latency_ms,
        "credential_configured": adapter.is_authenticated or bool(adapter.custom_isa_url),
        "processors": processors,
        "read_only": True,
        "not_provided_by_this_source": NOT_PROVIDED,
        "using_default_cloud_endpoint": adapter.QCS_API_BASE.rstrip("/") == "https://api.qcs.rigetti.com/v1",
    }


@router.get("/probe")
def probe_rigetti_source(_: str = Depends(require_operator)):
    return run_probe(RigettiProviderAdapter())
