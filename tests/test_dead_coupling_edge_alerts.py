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