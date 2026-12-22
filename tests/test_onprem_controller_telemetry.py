"""A site controller that serves calibration, couplers and jobs must reach the app."""
from urllib.error import URLError

from app.providers.onprem_adapter import OnPremiseProviderAdapter

FEED = {
    "/backends": {"backends": [{"backend_id": "qpu1", "qubit_count": 2}]},
    "/backends/qpu1/properties": {"qubits": [{"qubit_index": 0, "t1": 40.0}, {"bad": 1}]},
    "/backends/qpu1/connectivity": {"edges": [{"qubits": [0, 1]}]},
}


def test_reads_what_the_controller_serves(monkeypatch):
    def fake(self, url, timeout=8):
        path = url.removeprefix("http://ctl")
        if path in FEED:
            return FEED[path]
        raise URLError("404")

    monkeypatch.setattr(OnPremiseProviderAdapter, "_get_json", fake)
    adapter = OnPremiseProviderAdapter("http://ctl")
    assert adapter.get_backend_properties("qpu1")["qubits"] == [{"qubit_index": 0, "t1": 40.0}]
    assert adapter.get_connectivity("qpu1") == [{"qubits": [0, 1]}]
    assert adapter.get_jobs("qpu1") == []
