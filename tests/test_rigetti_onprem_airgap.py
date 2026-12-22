"""Air-gapped sites must still poll a locally hosted Rigetti system, and never the public cloud."""
from app.discovery.hardware_discovery import HardwareDiscoveryEngine


def _ids():
    return [row[0] for row in HardwareDiscoveryEngine.probe_environment()]


def test_airgap_polls_site_hosted_rigetti(monkeypatch):
    monkeypatch.setenv("AIRGAP_MODE", "true")
    monkeypatch.setenv("RIGETTI_QCS_API_BASE", "https://qcs.site.internal/v1")
    assert "rigetti_quantum" in _ids()


def test_airgap_never_polls_rigetti_cloud(monkeypatch):
    monkeypatch.setenv("AIRGAP_MODE", "true")
    monkeypatch.delenv("RIGETTI_QCS_API_BASE", raising=False)
    assert "rigetti_quantum" not in _ids()
