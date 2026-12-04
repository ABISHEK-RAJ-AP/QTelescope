"""Rigetti adapter lineage and authenticate honesty."""
from app.providers.rigetti_adapter import RigettiProviderAdapter


def test_rigetti_lineage_stub_before_any_fetch(monkeypatch):
    ad = RigettiProviderAdapter()

    def _no_isa(_pid):
        ad._last_isa_ok = False
        ad._serving_stale_cache = False
        return None

    monkeypatch.setattr(ad, "_fetch_instruction_set_architecture", _no_isa)
    assert ad.lineage_mode() == "stub"
    assert ad.authenticate() is False


def test_rigetti_lineage_live_after_isa_ok(monkeypatch):
    ad = RigettiProviderAdapter()
    fake = {"name": "Cepheus-1-108Q", "architecture": {"nodes": [{"id": 0}]}}

    def _fetch(_pid):
        ad._cached_isa["Cepheus-1-108Q"] = fake
        ad._cache_timestamps["Cepheus-1-108Q"] = 0
        ad._last_isa_ok = True
        ad._serving_stale_cache = False
        return fake

    monkeypatch.setattr(ad, "_fetch_instruction_set_architecture", _fetch)
    assert ad.authenticate() is True
    assert ad.lineage_mode() == "live"


def test_rigetti_lineage_replay_when_serving_stale_cache():
    ad = RigettiProviderAdapter()
    ad._cached_isa["x"] = {"architecture": {"nodes": []}}
    ad._serving_stale_cache = True
    ad._last_isa_ok = False
    assert ad.lineage_mode() == "replay"


def test_gate_cz_rule_filters_by_gate_name():
    from app.alerts.dynamic_eval import BackendEvalContext, evaluate_dynamic_rules
    from app.models.entities import AlertRuleModel

    rules = [
        AlertRuleModel(
            rule_id="r1",
            backend_id="rigetti_x",
            metric_name="GATE_ERROR_CZ",
            operator=">",
            threshold_value=0.01,
            severity="WARNING",
            enabled=True,
        )
    ]
    ctx = BackendEvalContext(
        operational=True,
        pending_jobs=None,
        estimated_wait_s=None,
        calibration_age_hours=None,
        calibration_freshness="Unknown",
        qubits=[],
        gates=[
            {"gate_name": "rz", "qubits": [0], "gate_error": 0.5},
            {"gate_name": "cz", "qubits": [0, 1], "gate_error": 0.03},
        ],
    )
    alerts = evaluate_dynamic_rules("rigetti_x", rules, ctx, active_by_key={}, now=__import__("datetime").datetime.utcnow())
    assert len(alerts) == 1
    assert alerts[0].alert_type == "HIGH_GATE_CZ"