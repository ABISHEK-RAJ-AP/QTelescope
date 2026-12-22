"""Dead coupling edge: topology without native 2Q gate error on that pair."""
from __future__ import annotations

import datetime

from app.alerts.dynamic_eval import BackendEvalContext, evaluate_dynamic_rules
from app.models.entities import AlertRuleModel


def test_dead_edge_fires_when_cz_missing_on_coupling():
    rules = [
        AlertRuleModel(
            rule_id="r_edge",
            backend_id="rigetti_x",
            metric_name="COUPLING_CZ_MISSING",
            operator="<",
            threshold_value=1.0,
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
        gates=[{"gate_name": "cz", "qubits": [0, 1], "gate_error": 0.01}],
        edges=[
            {"source_qubit": 0, "target_qubit": 1},
            {"source_qubit": 1, "target_qubit": 2},
        ],
    )
    now = datetime.datetime.now(datetime.timezone.utc)
    alerts = evaluate_dynamic_rules("rigetti_x", rules, ctx, active_by_key={}, now=now)
    assert len(alerts) == 1
    assert alerts[0].alert_type == "DEAD_COUPLING_EDGE"
    assert alerts[0].resource_id.endswith("_E1_2")

def test_every_vendor_native_2q_gate_counts_as_coupling_telemetry():
    from app.alerts.dynamic_eval import _enrich_coupling_edges
    from app.alerts.metric_catalog import ALERT_METRIC_SPECS

    names = ALERT_METRIC_SPECS["COUPLING_CZ_MISSING"]["gate_names"]
    for gate in ("ecr", "ms", "cz", "cx"):
        edges = _enrich_coupling_edges(
            [{"source_qubit": 0, "target_qubit": 1}],
            [{"gate_name": gate, "qubits": [0, 1], "gate_error": 0.01}],
            gate_names=set(names),
        )
        assert edges[0]["coupling_cz_present"] == 1.0, gate


def test_no_alert_when_the_source_reports_no_two_qubit_errors_at_all():
    rules = [AlertRuleModel(rule_id="r_edge", backend_id="lab", metric_name="COUPLING_CZ_MISSING",
                            operator="<", threshold_value=1.0, severity="WARNING", enabled=True)]
    ctx = BackendEvalContext(operational=True, pending_jobs=None, estimated_wait_s=None,
                             calibration_age_hours=None, calibration_freshness="Unknown", qubits=[], gates=[],
                             edges=[{"source_qubit": 0, "target_qubit": 1}])
    now = datetime.datetime.now(datetime.timezone.utc)
    assert evaluate_dynamic_rules("lab", rules, ctx, active_by_key={}, now=now) == []
