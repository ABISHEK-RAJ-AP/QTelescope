"""IBM job parsing, the generic REST source, the data matrix and calibration de-duplication."""
import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from app.providers.catalog import CATALOG, DATA_KINDS
from app.providers.ibm_adapter import ibm_base_url, parse_ibm_job
from app.providers.onprem_adapter import CustomRestAdapter

SEEN = []


class _Controller(BaseHTTPRequestHandler):
    def do_GET(self):
        SEEN.append(self.headers.get("Authorization"))
        body = {
            "/health": {"ok": True},
            "/backends": {"backends": [{"backend_id": "lab-1", "qubit_count": 2, "status": "online"}]},
            "/backends/lab-1/properties": {"qubits": [{"qubit_index": 0}], "gates": []},
            "/backends/lab-1/queue": {"pending_jobs": 3, "estimated_wait_seconds": 60},
            "/backends/lab-1/reservations": {"reservations": [{"start": "2026-12-23T10:00:00Z", "end": "2026-12-23T11:00:00Z"}]},
        }.get(self.path)
        self.send_response(200 if body is not None else 404)
        self.end_headers()
        self.wfile.write(json.dumps(body).encode())

    def log_message(self, *args):
        pass


def test_custom_source_reports_what_it_serves():
    server = ThreadingHTTPServer(("127.0.0.1", 0), _Controller)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        adapter = CustomRestAdapter(endpoint_url=f"http://127.0.0.1:{server.server_port}", token="secret")
        served = {r["key"]: r["served"] for r in adapter.check()}
        assert served == {"devices": True, "qubits": True, "gates": False, "coupling": False,
                          "queue": True, "jobs": False, "reservations": True}
        assert adapter.discover_backends()[0]["provider_id"] == "custom_integration"
        assert adapter.get_backend_status("lab-1")["pending_jobs"] == 3
        assert "Bearer secret" in SEEN
    finally:
        server.shutdown()


def test_ibm_job_row():
    job = {"id": "j1", "created": "2026-12-22T10:00:00Z", "state": {"status": "Cancelled", "reason_code": 1305, "reason": "too long"}}
    row = parse_ibm_job(job, {"timestamps": {"running": "2026-12-22T10:01:00Z"}, "usage": {"quantum_seconds": 12}})
    assert (row["status"], row["runtime"], row["failure_reason"]) == ("FAILED", 12, "too long")
    assert parse_ibm_job({"id": "x", "created": "t", "state": {"status": "odd"}}) is None
    assert ibm_base_url() == "https://quantum.cloud.ibm.com/api/v1"
    assert ibm_base_url("eu-de") == "https://eu-de.quantum.cloud.ibm.com/api/v1"


def test_every_provider_states_its_data():
    for provider in CATALOG:
        assert [d["key"] for d in provider["data"]] == [k for k, _ in DATA_KINDS]
        if provider["adapter"] == "stub":
            assert {d["status"] for d in provider["data"]} == {"no"}
