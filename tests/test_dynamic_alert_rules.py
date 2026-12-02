from types import SimpleNamespace

from app.alerts.alert_engine import AlertEngine
from app.alerts.dynamic_eval import compare
from app.alerts.metric_catalog import validate_rule_metric
from app.alerts.rule_defaults import default_rules_for_modality


def _rules(modality: str):
    return [SimpleNamespace(**spec) for spec in default_rules_for_modality(modality)]


def test_validate_metric_rejects_unknown():
    assert validate_rule_metric("NOT_A_METRIC", ">") is not None


def test_compare_operators():
    assert compare(">", 5, 4)
    assert not compare(">", 3, 4)
    assert compare("<", 3, 4)


def test_gate_error_rule_fires():
    rules = [
        SimpleNamespace(
            metric_name="GATE_ERROR_2Q",
            operator=">",
            threshold_value=0.02,
            severity="WARNING",
            enabled=True,
        )
    ]
    created = AlertEngine.evaluate_telemetry(
        backend_id="ibm_test",
        operational=True,
        pending_jobs=0,
        calibration_freshness="Fresh",
        calibration_age_hours=1.0,
        qubits_telemetry=[],
        gates_telemetry=[
            {"gate_name": "cz", "qubits": [0, 1], "gate_error": 0.05},
        ],
        existing_active_alerts=[],
        rules=rules,
    )
    assert any(a.alert_type == "HIGH_GATE_2Q" for a in created)


def test_custom_queue_wait_rule():
    rules = [
        SimpleNamespace(
            metric_name="QUEUE_WAIT",
            operator=">",
            threshold_value=100.0,
            severity="WARNING",
            enabled=True,
        )
    ]
    created = AlertEngine.evaluate_telemetry(
        backend_id="ibm_test",
        operational=True,
        pending_jobs=0,
        calibration_freshness="Fresh",
        calibration_age_hours=1.0,
        qubits_telemetry=[],
        existing_active_alerts=[],
        rules=rules,
        estimated_wait_s=250.0,
    )
    assert any(a.alert_type == "HIGH_QUEUE_WAIT" for a in created)


def test_superconducting_t1_with_default_rules():
    rules = _rules("superconducting")
    created = AlertEngine.evaluate_telemetry(
        backend_id="ibm_test",
        operational=True,
        pending_jobs=0,
        calibration_freshness="Fresh",
        calibration_age_hours=1.0,
        qubits_telemetry=[{"qubit_index": 1, "t1": 35.0}],
        existing_active_alerts=[],
        rules=rules,
    )
    assert any(a.alert_type == "LOW_T1" for a in created)