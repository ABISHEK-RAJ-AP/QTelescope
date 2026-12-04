import datetime
import uuid
from typing import Any, Dict, List, Optional

from app.alerts.dynamic_eval import BackendEvalContext, evaluate_dynamic_rules, resolve_dynamic_rules
from app.models.entities import AlertModel, AlertRuleModel


class AlertEngine:
    """Evaluates rule thresholds against incoming telemetry and creates structured alert events."""

    @staticmethod
    def _touch_open(
        active_by_key: Dict[str, AlertModel],
        key: str,
        *,
        message: str,
        current_value: Optional[float],
        threshold_value: Optional[float],
        now: datetime.datetime,
    ) -> None:
        alt = active_by_key.get(key)
        if not alt or (alt.status or "ACTIVE") not in ("ACTIVE", "ACKNOWLEDGED"):
            return
        alt.message = message
        if current_value is not None:
            alt.current_value = current_value
        if threshold_value is not None:
            alt.threshold_value = threshold_value
        alt.detected_at = now

    @staticmethod
    def evaluate_telemetry(
        backend_id: str,
        operational: bool,
        pending_jobs: Optional[int],
        calibration_freshness: str,
        calibration_age_hours: Optional[float],
        qubits_telemetry: List[Dict[str, Any]],
        existing_active_alerts: List[AlertModel],
        *,
        rules: Optional[List[AlertRuleModel]] = None,
        gates_telemetry: Optional[List[Dict[str, Any]]] = None,
        coupling_edges: Optional[List[Dict[str, Any]]] = None,
        estimated_wait_s: Optional[float] = None,
        coherence: Optional[Dict[str, float]] = None,
        queue_threshold: float = 50.0,
        calibration_age_threshold: float = 24.0,
        readout_error_threshold: Optional[float] = None,
        rule_severities: Optional[Dict[str, str]] = None,
    ) -> List[AlertModel]:
        coh = coherence if coherence is not None else {"t1_crit_us": 40.0, "t2_crit_us": 30.0, "t1_warn_us": 50.0}
        raw_warn = coh.get("t1_warn_us")
        t1_warn = float(raw_warn) if raw_warn is not None else None

        active_by_key = {
            f"{a.resource_type}:{a.resource_id}:{a.alert_type}": a
            for a in existing_active_alerts
            if (a.status or "ACTIVE") in ("ACTIVE", "ACKNOWLEDGED")
        }
        active_keys = set(active_by_key.keys())
        now = datetime.datetime.utcnow()
        new_alerts: List[AlertModel] = []

        key = f"BACKEND:{backend_id}:BACKEND_OFFLINE"
        if not operational and key in active_keys:
            AlertEngine._touch_open(
                active_by_key,
                key,
                message=f"Backend {backend_id} is currently offline or unreachable.",
                current_value=0.0,
                threshold_value=1.0,
                now=now,
            )
        elif not operational and key not in active_keys:
            new_alerts.append(
                AlertModel(
                    alert_id=f"alt_{uuid.uuid4().hex[:8]}",
                    resource_type="BACKEND",
                    resource_id=backend_id,
                    alert_type="BACKEND_OFFLINE",
                    severity="CRITICAL",
                    message=f"Backend {backend_id} is currently offline or unreachable.",
                    current_value=0.0,
                    threshold_value=1.0,
                    detected_at=now,
                    status="ACTIVE",
                )
            )

        rule_rows = list(rules or [])
        if rule_rows:
            ctx = BackendEvalContext(
                operational=operational,
                pending_jobs=pending_jobs,
                estimated_wait_s=estimated_wait_s,
                calibration_age_hours=calibration_age_hours,
                calibration_freshness=calibration_freshness or "Unknown",
                qubits=qubits_telemetry or [],
                gates=gates_telemetry or [],
                edges=coupling_edges or [],
            )
            new_alerts.extend(
                evaluate_dynamic_rules(
                    backend_id,
                    rule_rows,
                    ctx,
                    active_by_key,
                    now=now,
                )
            )

        return new_alerts

    @staticmethod
    def _alert_backend_id(alert: AlertModel) -> str:
        rid = alert.resource_id or ""
        if alert.resource_type == "QUBIT" and "_Q" in rid:
            return rid.rsplit("_Q", 1)[0]
        if alert.resource_type == "GATE" and "_" in rid:
            return rid.split("_", 1)[0]
        if alert.resource_type == "EDGE" and "_E" in rid:
            return rid.rsplit("_E", 1)[0]
        return rid

    @staticmethod
    def _qubit_index_from_alert(alert: AlertModel) -> Optional[int]:
        rid = alert.resource_id or ""
        if "_Q" not in rid:
            return None
        try:
            return int(rid.rsplit("_Q", 1)[1])
        except (TypeError, ValueError):
            return None

    @staticmethod
    def resolve_recovered_alerts(
        backend_id: str,
        operational: bool,
        pending_jobs: Optional[int],
        calibration_freshness: str,
        calibration_age_hours: Optional[float],
        qubits_telemetry: List[Dict[str, Any]],
        open_alerts: List[AlertModel],
        *,
        rules: Optional[List[AlertRuleModel]] = None,
        gates_telemetry: Optional[List[Dict[str, Any]]] = None,
        coupling_edges: Optional[List[Dict[str, Any]]] = None,
        estimated_wait_s: Optional[float] = None,
        coherence: Optional[Dict[str, float]] = None,
        queue_threshold: float = 50.0,
        calibration_age_threshold: float = 24.0,
        readout_error_threshold: Optional[float] = None,
    ) -> int:
        coh = coherence if coherence is not None else {"t1_crit_us": 40.0, "t2_crit_us": 30.0, "t1_warn_us": 50.0}
        raw_warn = coh.get("t1_warn_us")
        t1_warn = float(raw_warn) if raw_warn is not None else None
        now = datetime.datetime.utcnow()
        resolved = 0

        for alert in open_alerts:
            if (alert.status or "ACTIVE") != "ACTIVE":
                continue
            if AlertEngine._alert_backend_id(alert) != backend_id:
                continue
            if alert.alert_type == "BACKEND_OFFLINE" and operational:
                alert.status = "RESOLVED"
                alert.resolved_at = now
                resolved += 1

        rule_rows = list(rules or [])
        if rule_rows:
            ctx = BackendEvalContext(
                operational=operational,
                pending_jobs=pending_jobs,
                estimated_wait_s=estimated_wait_s,
                calibration_age_hours=calibration_age_hours,
                calibration_freshness=calibration_freshness or "Unknown",
                qubits=qubits_telemetry or [],
                gates=gates_telemetry or [],
                edges=coupling_edges or [],
            )
            resolved += resolve_dynamic_rules(
                backend_id,
                rule_rows,
                ctx,
                open_alerts,
                now=now,
                t1_recover_floor=t1_warn,
            )

        return resolved