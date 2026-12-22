import json
import logging
import os
from typing import Any, Dict, List, Optional
from urllib.error import HTTPError, URLError
from urllib.parse import quote
from urllib.request import HTTPRedirectHandler, Request, build_opener

from app.core.config import settings
from app.core.mock_data import (
    get_mock_backend,
    get_mock_backend_properties,
    get_mock_backend_status,
    get_mock_connectivity,
    get_mock_jobs,
)
from app.providers.base import ADAPTER_USER_AGENT, BaseProviderAdapter

logger = logging.getLogger("OnPremiseProviderAdapter")
UA = ADAPTER_USER_AGENT


class _NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None


def parse_onprem_backends(
    payload: Any, endpoint_url: str, provider_id: str = "cdac_quantum"
) -> List[Dict[str, Any]]:
    if isinstance(payload, dict):
        rows = payload.get("backends") or payload.get("devices") or payload.get("qpus") or []
        if isinstance(payload.get("backend_id"), str):
            rows = [payload]
    elif isinstance(payload, list):
        rows = payload
    else:
        rows = []

    out = []
    for item in rows:
        if not isinstance(item, dict):
            continue
        bid = item.get("backend_id") or item.get("id") or item.get("name")
        if not bid:
            continue
        qubits = item.get("qubit_count") or item.get("n_qubits") or item.get("qubits")
        try:
            qubits = int(qubits) if qubits is not None else 0
        except (TypeError, ValueError):
            qubits = 0
        status = str(item.get("operational_status") or item.get("status") or "").upper()
        online = status in ("ONLINE", "AVAILABLE", "ACTIVE", "OK")
        out.append({
            "backend_id": str(bid),
            "provider_id": provider_id,
            "backend_name": item.get("backend_name") or item.get("name") or str(bid),
            "backend_type": item.get("backend_type") or "hardware",
            "qpu_modality": item.get("qpu_modality") or "on_prem",
            "topology_type": item.get("topology_type") or "unknown",
            "qubit_count": qubits,
            "operational_status": "ONLINE" if online or status == "" else "OFFLINE",
            "status_message": item.get("status_message") or item.get("status") or endpoint_url,
            "configuration_version": str(item.get("configuration_version") or ""),
            "basis_gates": item.get("basis_gates") or [],
            "modality_extensions": {"controller": endpoint_url},
        })
    return out


class OnPremiseProviderAdapter(BaseProviderAdapter):
    """Lab controller REST. No invented PARAM QSim when mock is off."""

    provider_id = "cdac_quantum"

    def __init__(self, endpoint_url: str = None, token: str = None):
        self.endpoint_url = (endpoint_url or self._default_url() or "").rstrip("/")
        self.token = (token or self._default_token() or "").strip()
        self.is_connected = False
        self._live_backends: Optional[List[Dict[str, Any]]] = None
        if self.endpoint_url:
            self._probe()

    def _default_url(self) -> str:
        return settings.ONPREM_QPU_URL or os.getenv("ONPREM_QPU_URL") or ""

    def _default_token(self) -> str:
        from app.providers.catalog import stored_secret_token

        return stored_secret_token(self.provider_id)

    def _mock(self) -> bool:
        """Only the C-DAC simulator has demo data."""
        return bool(settings.ENABLE_MOCK_DATA) and not self.is_connected

    def authenticate(self) -> bool:
        return True

    def lineage_mode(self) -> str:
        if self.is_connected:
            return "live"
        return "simulated" if self._mock() else "live"

    def _get_json(self, url: str, timeout: int = 8) -> Any:
        opener = build_opener(_NoRedirect)
        headers = {"Accept": "application/json", "User-Agent": UA}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"  # redirects are refused, so it stays here
        req = Request(url, headers=headers, method="GET")
        with opener.open(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            if not raw.strip():
                return {"ok": True}
            return json.loads(raw)

    def _probe(self) -> None:
        base = self.endpoint_url
        for suffix in ("/health", "/backends", "/api/backends", ""):
            url = f"{base}{suffix}" if suffix else base
            try:
                payload = self._get_json(url)
                self.is_connected = True
                parsed = parse_onprem_backends(payload, base, self.provider_id)
                if parsed:
                    self._live_backends = parsed
                    return
                if suffix == "/health" or (isinstance(payload, dict) and payload.get("ok")):
                    self._live_backends = []
                    continue
                if isinstance(payload, dict) and not parsed:
                    continue
            except (HTTPError, URLError, TimeoutError, ValueError, OSError) as err:
                logger.info("On-prem probe %s failed: %s", url, err)
        if not self.is_connected:
            self._live_backends = []

    def discover_backends(self) -> List[Dict[str, Any]]:
        if self.is_connected:
            return list(self._live_backends or [])
        if self._mock():
            b = get_mock_backend("cdac_qsim_param")
            return [b] if b else []
        return []

    def get_backend_status(self, backend_id: str) -> Dict[str, Any]:
        for b in self.discover_backends():
            if b.get("backend_id") == backend_id:
                queue = self._optional(backend_id, "queue")
                queue = queue if isinstance(queue, dict) else {}
                return {
                    "backend_id": backend_id,
                    "operational": b.get("operational_status") == "ONLINE",
                    "pending_jobs": queue.get("pending_jobs"),
                    "estimated_wait_time": queue.get("estimated_wait_seconds"),
                    "status_message": b.get("status_message") or "",
                }
        if self._mock():
            return get_mock_backend_status(backend_id)
        return {
            "backend_id": backend_id,
            "operational": False,
            "pending_jobs": None,
            "status_message": "Controller unreachable" if not self.is_connected else "Not found",
        }

    def _optional(self, backend_id: str, name: str) -> Any:
        """GET {base}/backends/{id}/{name}; None when the controller does not serve it."""
        if not self.is_connected:
            return None
        url = f"{self.endpoint_url}/backends/{quote(backend_id, safe='')}/{name}"
        try:
            return self._get_json(url)
        except (HTTPError, URLError, TimeoutError, ValueError, OSError) as err:
            logger.info("On-prem %s not available: %s", url, err)
            return None

    def get_backend_properties(self, backend_id: str) -> Dict[str, Any]:
        if self._mock():
            return get_mock_backend_properties(backend_id)
        data = self._optional(backend_id, "properties")
        data = data if isinstance(data, dict) else {}
        return {
            "backend_id": backend_id,
            "calibration_timestamp": data.get("calibration_timestamp"),
            "qubits": [q for q in data.get("qubits") or [] if isinstance(q, dict) and "qubit_index" in q],
            "gates": [g for g in data.get("gates") or [] if isinstance(g, dict) and g.get("qubits")],
            "general_properties": data.get("general_properties") or {},
        }

    def get_connectivity(self, backend_id: str) -> List[Dict[str, Any]]:
        if self._mock():
            return get_mock_connectivity(backend_id)
        data = self._optional(backend_id, "connectivity")
        rows = data.get("edges") if isinstance(data, dict) else data
        return [e for e in rows or [] if isinstance(e, dict) and len(e.get("qubits") or []) == 2]

    def get_jobs(self, backend_id: str, limit: int = 15) -> List[Dict[str, Any]]:
        if self._mock():
            return get_mock_jobs(backend_id, limit=limit)
        data = self._optional(backend_id, "jobs")
        rows = data.get("jobs") if isinstance(data, dict) else data
        return [
            {**j, "backend_id": backend_id}
            for j in rows or []
            if isinstance(j, dict) and j.get("job_id") and j.get("status") and j.get("submitted_at")
        ][:limit]

    def get_reservations(self, backend_id: str) -> List[Dict[str, Any]]:
        """Booked windows from the site scheduler. No demo data: an empty list means none are served."""
        data = self._optional(backend_id, "reservations")
        rows = data.get("reservations") if isinstance(data, dict) else data
        return [
            {k: r.get(k) for k in ("id", "start", "end", "holder", "purpose")}
            for r in rows or []
            if isinstance(r, dict) and r.get("start") and r.get("end")
        ]

    def check(self) -> List[Dict[str, Any]]:
        """What this source serves right now, one row per kind of data. Nothing is stored."""
        devices = self.discover_backends() if self.is_connected else []
        rows = [{"key": "devices", "served": bool(devices), "count": len(devices)}]
        if not devices:
            return rows
        bid = devices[0]["backend_id"]
        props = self.get_backend_properties(bid)
        status = self.get_backend_status(bid)
        counts = {
            "qubits": len(props["qubits"]),
            "gates": len(props["gates"]),
            "coupling": len(self.get_connectivity(bid)),
            "queue": 1 if status.get("pending_jobs") is not None else 0,
            "jobs": len(self.get_jobs(bid)),
            "reservations": len(self.get_reservations(bid)),
        }
        return rows + [{"key": k, "served": n > 0, "count": n} for k, n in counts.items()]


class CustomRestAdapter(OnPremiseProviderAdapter):
    """Any site or gateway API that serves the controller contract. Never falls back to demo data."""

    provider_id = "custom_integration"

    def _default_url(self) -> str:
        from app.providers.catalog import load_stored

        return (load_stored().get(self.provider_id) or {}).get("endpoint_url", "")

    def _mock(self) -> bool:
        return False
