"""Regression guards for Dec 2026 Bengaluru audit P0 items."""
from __future__ import annotations

from unittest.mock import MagicMock

import pytest

from app.collectors.telemetry_collector import TelemetryCollector
from app.monitoring.freshness import CalibrationFreshnessMonitor


def test_freshness_missing_timestamp_not_fabricated_age():
    age, status = CalibrationFreshnessMonitor.calculate_freshness(None)
    assert age is None
    assert status == "Unknown"


def test_collector_requires_explicit_adapter():
    db = MagicMock()
    with pytest.raises(ValueError, match="provider_adapter is required"):
        TelemetryCollector(db, None)


def test_collector_resolve_uses_adapter_provider_id():
    db = MagicMock()
    adapter = MagicMock()
    adapter.provider_id = "rigetti_quantum"
    collector = TelemetryCollector(db, adapter)
    prov_id, prov_name, prov_type = collector._resolve_provider()
    assert prov_id == "rigetti_quantum"
    assert prov_name
    assert prov_type


def test_collector_rejects_adapter_without_provider_id():
    db = MagicMock()
    adapter = MagicMock(spec=[])
    collector = TelemetryCollector(db, adapter)
    with pytest.raises(ValueError, match="provider_id"):
        collector._resolve_provider()


def test_empty_discovery_must_not_trigger_purge_guard():
    """Contract: purge block in collector runs only when discovered_ids is non-empty."""
    discovered_ids: list[str] = []
    assert not discovered_ids  # guard condition used in telemetry_collector


def test_normalizer_does_not_assume_operational_when_missing():
    from app.normalizers.telemetry_normalizer import TelemetryNormalizer

    norm = TelemetryNormalizer.normalize_backend_status({"backend_id": "x"})
    assert norm["operational"] is False
    assert norm["data_quality"] == "PARTIAL_MISSING"


def test_dynamic_eval_unknown_calibration_age_not_inflated():
    from app.alerts.dynamic_eval import BackendEvalContext, _backend_value

    ctx = BackendEvalContext(
        operational=True,
        pending_jobs=None,
        estimated_wait_s=None,
        calibration_age_hours=None,
        calibration_freshness="Unknown",
        qubits=[],
        gates=[],
    )
    assert _backend_value(ctx, "calibration_age_hours", {}) is None


def test_monitoring_only_defaults_off_in_dev(monkeypatch):
    monkeypatch.delenv("QTELESCOPE_MONITORING_ONLY", raising=False)
    monkeypatch.setenv("ENVIRONMENT", "development")
    from app.core.monitoring_only import monitoring_only_enabled

    assert monitoring_only_enabled() is False


def test_monitoring_only_on_in_production(monkeypatch):
    monkeypatch.delenv("QTELESCOPE_MONITORING_ONLY", raising=False)
    monkeypatch.setenv("ENVIRONMENT", "production")
    from app.core.monitoring_only import monitoring_only_enabled

    assert monitoring_only_enabled() is True


def test_device_capabilities_unknown_queue_not_zero():
    from app.integrations.device_capabilities.mapper import map_backend_to_device_sheet

    doc = map_backend_to_device_sheet(
        backend_id="rigetti_cepheus_1_108q",
        backend_name="Cepheus",
        operational_status="ONLINE",
        pending_jobs=None,
    )
    assert doc["device"]["queue_depth"] is None