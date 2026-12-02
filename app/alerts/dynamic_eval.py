"""Evaluate per-backend alert rules against telemetry (catalog-driven thresholds)."""
from __future__ import annotations

import statistics
import uuid
from dataclasses import dataclass
from typing import Any, Dict, List, Optional

from app.alerts.metric_catalog import ALLOWED_OPERATORS, get_spec
from app.models.entities import AlertModel, AlertRuleModel


def compare(operator: str, value: float, threshold: float) -> bool:
    op = (operator or "").strip()
    if op == "<":
        return value < threshold
    if op == "<=":
        return value <= threshold
    if op == ">":
        return value > threshold
    if op == ">=":
        return value >= threshold
    if op == "==":
        return value == threshold
    return False


def compare_cleared(operator: str, value: float, threshold: float) -> bool:
    """True when the alert condition is no longer met (for auto-resolve)."""
    return not compare(operator, value, threshold)


@dataclass
class BackendEvalContext:
    operational: bool
    pending_jobs: Optional[int]
    estimated_wait_s: Optional[float]
    calibration_age_hours: Optional[float]
    calibration_freshness: str
    qubits: List[Dict[str, Any]]
    gates: List[Dict[str, Any]]


def _enrich_qubits_frequency_drift(qubits: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    freqs = [float(q["frequency"]) for q in qubits if q.get("frequency") is not None]
    if len(freqs) < 2:
        return qubits
    median_ghz = statistics.median(freqs)
    out = []
    for q in qubits:
        row = dict(q)
        if q.get("frequency") is not None:
            row["frequency_drift_mhz"] = abs(float(q["frequency"]) - median_ghz) * 1000.0
        out.append(row)
    return out


def _backend_value(ctx: BackendEvalContext, field: str, spec: Dict[str, Any]) -> Optional[float]:
    if field == "pending_jobs":
        return None if ctx.pending_jobs is None else float(ctx.pending_jobs)
    if field == "estimated_wait_s":
        return None if ctx.estimated_wait_s is None else float(ctx.estimated_wait_s)
    if field == "calibration_age_hours":
        if ctx.calibration_age_hours is None:
            if ctx.calibration_freshness in ("Stale", "Unknown"):
                return 9999.0
            return None
        return float(ctx.calibration_age_hours)
    return None


def _resource_key(spec: Dict[str, Any], backend_id: str, resource_suffix: str) -> str:
    return f"{spec['resource_type']}:{resource_suffix}:{spec['alert_type']}"


def evaluate_dynamic_rules(
    backend_id: str,
    rules: List[AlertRuleModel],
    ctx: BackendEvalContext,
    active_by_key: Dict[str, AlertModel],
    *,
    now,
) -> List[AlertModel]:
    from app.alerts.alert_engine import AlertEngine

    active_keys = set(active_by_key.keys())
    new_alerts: List[AlertModel] = []
    qubits = _enrich_qubits_frequency_drift(ctx.qubits)

    for rule in rules:
        if not rule.enabled:
            continue
        spec = get_spec(rule.metric_name)
        if not spec:
            continue
        op = (rule.operator or spec["default_operator"]).strip()
        if op not in ALLOWED_OPERATORS:
            continue
        threshold = float(rule.threshold_value)
        severity = (rule.severity or "WARNING").upper()
        scope = spec["scope"]

        if scope == "backend":
            val = _backend_value(ctx, spec["field"], spec)
            if val is None:
                continue
            if not compare(op, val, threshold):
                continue
            suffix = backend_id
            key = _resource_key(spec, backend_id, suffix)
            msg = (
                f"{backend_id}: {spec['label']} is {val:g} "
                f"({op} {threshold:g} {spec.get('unit', '').strip()})."
            ).strip()
            if key in active_keys:
                AlertEngine._touch_open(
                    active_by_key,
                    key,
                    message=msg,
                    current_value=val,
                    threshold_value=threshold,
                    now=now,
                )
            else:
                new_alerts.append(
                    AlertModel(
                        alert_id=f"alt_{uuid.uuid4().hex[:8]}",
                        resource_type=spec["resource_type"],
                        resource_id=backend_id,
                        alert_type=spec["alert_type"],
                        severity=severity,
                        message=msg,
                        current_value=val,
                        threshold_value=threshold,
                        detected_at=now,
                        status="ACTIVE",
                    )
                )
            continue

        if scope == "qubit":
            field = spec["field"]
            for q in qubits:
                raw = q.get(field)
                if raw is None:
                    continue
                val = float(raw)
                if not compare(op, val, threshold):
                    continue
                q_idx = q.get("qubit_index")
                if q_idx is None:
                    continue
                suffix = f"{backend_id}_Q{q_idx}"
                key = _resource_key(spec, backend_id, suffix)
                msg = (
                    f"Q{q_idx} on {backend_id}: {spec['label']} is {val:g} "
                    f"({op} {threshold:g}{(' ' + spec['unit']) if spec.get('unit') else ''})."
                )
                if key in active_keys:
                    AlertEngine._touch_open(
                        active_by_key,
                        key,
                        message=msg,
                        current_value=val,
                        threshold_value=threshold,
                        now=now,
                    )
                else:
                    new_alerts.append(
                        AlertModel(
                            alert_id=f"alt_{uuid.uuid4().hex[:8]}",
                            resource_type=spec["resource_type"],
                            resource_id=suffix,
                            alert_type=spec["alert_type"],
                            severity=severity,
                            message=msg,
                            current_value=val,
                            threshold_value=threshold,
                            detected_at=now,
                            status="ACTIVE",
                        )
                    )
            continue

        if scope == "gate":
            arity = int(spec.get("gate_qubits", 2))
            for g in ctx.gates:
                qs = g.get("qubits") or []
                if len(qs) != arity:
                    continue
                raw = g.get(spec["field"])
                if raw is None:
                    continue
                val = float(raw)
                if not compare(op, val, threshold):
                    continue
                gname = str(g.get("gate_name") or g.get("name") or "_".join(map(str, qs)))
                suffix = f"{backend_id}_{gname}"
                key = _resource_key(spec, backend_id, suffix)
                msg = (
                    f"Gate {gname} on {backend_id}: {spec['label']} is {val:g} "
                    f"({op} {threshold:g})."
                )
                if key in active_keys:
                    AlertEngine._touch_open(
                        active_by_key,
                        key,
                        message=msg,
                        current_value=val,
                        threshold_value=threshold,
                        now=now,
                    )
                else:
                    new_alerts.append(
                        AlertModel(
                            alert_id=f"alt_{uuid.uuid4().hex[:8]}",
                            resource_type=spec["resource_type"],
                            resource_id=suffix,
                            alert_type=spec["alert_type"],
                            severity=severity,
                            message=msg,
                            current_value=val,
                            threshold_value=threshold,
                            detected_at=now,
                            status="ACTIVE",
                        )
                    )

    return new_alerts


def resolve_dynamic_rules(
    backend_id: str,
    rules: List[AlertRuleModel],
    ctx: BackendEvalContext,
    open_alerts: List[AlertModel],
    *,
    now,
    t1_recover_floor: Optional[float] = None,
) -> int:
    """Auto-resolve ACTIVE alerts for catalog metrics when condition clears."""
    from app.alerts.alert_engine import AlertEngine

    qubits = _enrich_qubits_frequency_drift(ctx.qubits)
    q_by_idx = {q.get("qubit_index"): q for q in qubits if q.get("qubit_index") is not None}
    catalog_types = {s["alert_type"] for s in __import__("app.alerts.metric_catalog", fromlist=["ALERT_METRIC_SPECS"]).ALERT_METRIC_SPECS.values()}
    rules_by_type = {}
    for r in rules:
        if not r.enabled:
            continue
        sp = get_spec(r.metric_name)
        if sp:
            rules_by_type[sp["alert_type"]] = r

    resolved = 0
    for alert in open_alerts:
        if (alert.status or "ACTIVE") != "ACTIVE":
            continue
        if AlertEngine._alert_backend_id(alert) != backend_id:
            continue
        atype = alert.alert_type
        if atype not in catalog_types:
            continue

        rule = rules_by_type.get(atype)
        if not rule:
            continue
        spec = get_spec(rule.metric_name)
        if not spec:
            continue
        op = (rule.operator or spec["default_operator"]).strip()
        threshold = float(rule.threshold_value)

        recovered = False
        if spec["scope"] == "backend":
            val = _backend_value(ctx, spec["field"], spec)
            if val is not None:
                recovered = compare_cleared(op, val, threshold)
            elif atype == "STALE_CALIBRATION":
                recovered = ctx.calibration_freshness not in ("Stale", "Unknown")
        elif spec["scope"] == "qubit":
            q_idx = AlertEngine._qubit_index_from_alert(alert)
            q = q_by_idx.get(q_idx) if q_idx is not None else None
            if q is None:
                continue
            field = spec["field"]
            raw = q.get(field)
            if raw is None:
                continue
            val = float(raw)
            if atype == "LOW_T1" and t1_recover_floor is not None:
                recovered = val >= float(t1_recover_floor)
            else:
                recovered = compare_cleared(op, val, threshold)
        elif spec["scope"] == "gate":
            rid = alert.resource_id or ""
            gname = rid.replace(f"{backend_id}_", "", 1) if rid.startswith(backend_id) else rid
            g = next(
                (x for x in ctx.gates if str(x.get("gate_name") or x.get("name") or "") == gname),
                None,
            )
            if g is None:
                continue
            raw = g.get(spec["field"])
            if raw is None:
                continue
            recovered = compare_cleared(op, float(raw), threshold)

        if recovered:
            alert.status = "RESOLVED"
            alert.resolved_at = now
            resolved += 1

    return resolved