import datetime

from app.alerts.dynamic_eval import BackendEvalContext, resolve_dynamic_rules
from app.models.entities import AlertModel, AlertRuleModel


def _alert(atype, status="ACTIVE"):
    return AlertModel(alert_id=atype + status, resource_type="QUBIT", resource_id="sim_a_Q1",
                      alert_type=atype, severity="CRITICAL", message="m", status=status)


def test_alerts_with_no_enabled_rule_resolve_but_others_stay():
    ctx = BackendEvalContext(operational=True, pending_jobs=0, estimated_wait_s=None, calibration_age_hours=48.0,
                             calibration_freshness="Stale", qubits=[], gates=[], edges=[])
    rules = [AlertRuleModel(rule_id="r", metric_name="CALIBRATION_AGE", operator=">", threshold_value=24,
                            severity="WARNING", enabled=True)]
    orphan, acked, offline = _alert("LOW_T1"), _alert("LOW_T2", "ACKNOWLEDGED"), _alert("BACKEND_OFFLINE")
    resolve_dynamic_rules("sim_a", rules, ctx, [orphan, acked, offline], now=datetime.datetime.utcnow())
    assert orphan.status == "RESOLVED"
    assert acked.status == "ACKNOWLEDGED" and offline.status == "ACTIVE"
