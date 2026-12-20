"""Admin: alert rule catalog, CRUD, copy/reset and threshold preview."""
import logging

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from typing import List, Optional
from app.core.database import get_db
from app.models.entities import (
    AlertRuleModel, BackendModel,
)
from app.schemas.schemas import (
    AlertRuleSchema,
    AlertRuleCreateSchema, AlertRuleUpdateSchema, AlertRulesCopySchema
)
from app.core.rbac import require_admin
from app.alerts.rule_backend import (
    copy_backend_rules,
    ensure_backend_rules,
    list_backend_rules,
    migrate_legacy_fleet_rules,
    new_rule_id,
    reset_backend_rules,
)
from app.alerts.rule_eval import effective_thresholds, load_rules
from app.alerts.metric_catalog import list_alert_metrics, validate_rule_metric
from app.analytics.modality_thresholds import normalize_modality, modality_profile

_MODALITIES = ("superconducting", "trapped_ion", "neutral_atom", "simulator")

logger = logging.getLogger("admin.alert_rules")

router = APIRouter(prefix="/admin", tags=["Administration"])

@router.get("/alert-rule-metrics")
def get_alert_rule_metrics(_: str = Depends(require_admin)):
    """Inspectable catalog of metrics that support threshold alert rules."""
    return {
        "metrics": list_alert_metrics(),
        "operators": ["<", "<=", ">", ">=", "=="],
        "note": "Rules are evaluated each collector cycle against stored telemetry for the selected backend.",
    }


@router.get("/alert-rules", response_model=List[AlertRuleSchema])
def get_alert_rules(
    backend_id: str = Query(..., min_length=1),
    db: Session = Depends(get_db),
    _: str = Depends(require_admin),
):
    backend = db.query(BackendModel).filter(BackendModel.backend_id == backend_id).first()
    if not backend:
        raise HTTPException(status_code=404, detail="Backend not found")
    migrate_legacy_fleet_rules(db)
    return list_backend_rules(db, backend_id)

@router.post("/alert-rules", response_model=AlertRuleSchema)
def create_alert_rule(
    rule_in: AlertRuleCreateSchema,
    db: Session = Depends(get_db),
    _: str = Depends(require_admin),
):
    """Create an alert rule scoped to one backend."""
    backend_id = rule_in.backend_id.strip()
    backend = db.query(BackendModel).filter(BackendModel.backend_id == backend_id).first()
    if not backend:
        raise HTTPException(status_code=404, detail="Backend not found")
    migrate_legacy_fleet_rules(db)
    ensure_backend_rules(db, backend_id)
    metric = rule_in.metric_name.strip().upper()
    v_err = validate_rule_metric(metric, rule_in.operator)
    if v_err:
        raise HTTPException(status_code=400, detail=v_err)
    rule_id = (rule_in.rule_id or new_rule_id(backend_id, metric)).strip().replace(" ", "_")

    existing = db.query(AlertRuleModel).filter(AlertRuleModel.rule_id == rule_id).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"Alert rule with ID '{rule_id}' already exists.")

    rule = AlertRuleModel(
        rule_id=rule_id,
        backend_id=backend_id,
        metric_name=metric,
        operator=rule_in.operator.strip(),
        threshold_value=rule_in.threshold_value,
        severity=rule_in.severity.strip().upper(),
        enabled=rule_in.enabled,
        description=rule_in.description or f"Trigger alert when {metric} {rule_in.operator} {rule_in.threshold_value}"
    )
    db.add(rule)
    db.commit()
    db.refresh(rule)
    return rule

@router.put("/alert-rules/{rule_id}", response_model=AlertRuleSchema)
def update_alert_rule(
    rule_id: str,
    update_in: AlertRuleUpdateSchema,
    db: Session = Depends(get_db),
    _: str = Depends(require_admin),
):
    rule = db.query(AlertRuleModel).filter(AlertRuleModel.rule_id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail=f"Alert rule '{rule_id}' not found.")
    
    if update_in.metric_name is not None:
        rule.metric_name = update_in.metric_name.strip().upper()
    if update_in.operator is not None:
        rule.operator = update_in.operator.strip()
    metric = rule.metric_name.strip().upper()
    operator = rule.operator.strip()
    v_err = validate_rule_metric(metric, operator)
    if v_err:
        raise HTTPException(status_code=400, detail=v_err)
    if update_in.threshold_value is not None:
        rule.threshold_value = update_in.threshold_value
    if update_in.severity is not None:
        rule.severity = update_in.severity.strip().upper()
    if update_in.enabled is not None:
        rule.enabled = update_in.enabled
    if update_in.description is not None:
        rule.description = update_in.description

    db.commit()
    db.refresh(rule)
    return rule

@router.delete("/alert-rules/{rule_id}")
def delete_alert_rule(rule_id: str, db: Session = Depends(get_db), _: str = Depends(require_admin)):
    rule = db.query(AlertRuleModel).filter(AlertRuleModel.rule_id == rule_id).first()
    if not rule:
        raise HTTPException(status_code=404, detail=f"Alert rule '{rule_id}' not found.")
    db.delete(rule)
    db.commit()
    return {"status": "SUCCESS", "message": f"Alert rule '{rule_id}' deleted successfully."}


@router.post("/alert-rules/copy")
def copy_alert_rules(
    body: AlertRulesCopySchema,
    db: Session = Depends(get_db),
    _: str = Depends(require_admin),
):
    for bid in (body.source_backend_id, body.target_backend_id):
        if not db.query(BackendModel).filter(BackendModel.backend_id == bid).first():
            raise HTTPException(status_code=404, detail=f"Backend '{bid}' not found")
    migrate_legacy_fleet_rules(db)
    ensure_backend_rules(db, body.source_backend_id)
    count = copy_backend_rules(
        db,
        body.source_backend_id.strip(),
        body.target_backend_id.strip(),
        replace=body.replace,
    )
    return {"status": "SUCCESS", "rules_copied": count}


@router.post("/alert-rules/reset/{backend_id}")
def reset_alert_rules_for_backend(
    backend_id: str,
    db: Session = Depends(get_db),
    _: str = Depends(require_admin),
):
    if not db.query(BackendModel).filter(BackendModel.backend_id == backend_id).first():
        raise HTTPException(status_code=404, detail="Backend not found")
    migrate_legacy_fleet_rules(db)
    count = reset_backend_rules(db, backend_id)
    return {"status": "SUCCESS", "rules_reset": count}


@router.get("/alert-thresholds")
def get_alert_threshold_preview(
    backend_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    _: str = Depends(require_admin),
):
    """Resolved alert limits for a backend (from that backend's rule set)."""
    migrate_legacy_fleet_rules(db)
    backends = db.query(BackendModel).order_by(BackendModel.backend_name).all()
    backend_rows = []
    for b in backends:
        ensure_backend_rules(db, b.backend_id)
        rules = load_rules(db, b.backend_id)
        eff = effective_thresholds(rules, b.qpu_modality, b.backend_type)
        backend_rows.append(
            {
                "backend_id": b.backend_id,
                "backend_name": b.backend_name,
                "modality": normalize_modality(b.qpu_modality),
                "effective": eff,
            }
        )
    policy_hint = (
        "Each backend has its own rule set (defaults seeded from modality). "
        "Copy or reset rules per backend under Alert rules."
    )
    selected = None
    if backend_id:
        selected = next((r for r in backend_rows if r["backend_id"] == backend_id), None)
    return {
        "policy_hint": policy_hint,
        "modality_defaults": {k: modality_profile(k) for k in _MODALITIES},
        "backends": backend_rows,
        "selected": selected,
    }
