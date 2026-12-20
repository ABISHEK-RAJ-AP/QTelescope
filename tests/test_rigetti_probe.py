from app.api.rigetti_probe import run_probe


class _Adapter:
    QCS_API_BASE = "https://qcs.onprem.example/v1"
    is_authenticated = False
    custom_isa_url = None

    def __init__(self, listing, isa):
        self._listing, self._isa = listing, isa

    def _http_json(self, url, timeout=15):
        return self._listing

    def _fetch_instruction_set_architecture(self, pid):
        return self._isa


def test_probe_reports_counts_and_never_claims_queue_data():
    isa = {"architecture": {"nodes": [{}] * 108, "edges": [{}] * 150}}
    out = run_probe(_Adapter({"quantumProcessors": [{"id": "Cepheus-1-108Q"}]}, isa))
    assert out["reachable"] and out["processors"][0]["qubits"] == 108 and out["processors"][0]["couplers"] == 150
    assert out["source_host"] == "qcs.onprem.example" and out["using_default_cloud_endpoint"] is False
    assert "queue depth" in out["not_provided_by_this_source"] and out["read_only"] is True


def test_probe_unreachable_source_is_reported_not_faked():
    out = run_probe(_Adapter(None, None))
    assert out["reachable"] is False and out["processors"] == []
