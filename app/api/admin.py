import logging
import os
import subprocess
import sys
import uuid
from pathlib import Path
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy.orm import Session
from typing import List, Dict, Any, Optional
from pydantic import BaseModel, Field, field_validator
from app.core.config import settings
from app.core.database import get_db
from app.models.entities import (
    ProviderModel, CollectionScheduleModel, AlertRuleModel, BackendModel,
    BackendTelemetryModel, CalibrationSnapshotModel, JobRecordModel, AlertModel,
)
from app.schemas.schemas import (
    ProviderResponse, ScheduleUpdateSchema, AlertRuleSchema,
    AlertRuleCreateSchema, AlertRuleUpdateSchema, AlertRulesCopySchema, DashboardSummaryResponse
)
from app.providers.ibm_adapter import IBMProviderAdapter
from app.providers.rigetti_adapter import RigettiProviderAdapter
from app.providers.ionq_adapter import IonQProviderAdapter
from app.providers.onprem_adapter import OnPremiseProviderAdapter
from app.collectors.telemetry_collector import TelemetryCollector
from app.discovery.hardware_discovery import ensure_discovered
from app.core.provenance import (
    MOCK_BACKEND_IDS,
    database_storage_mode,
    platform_data_mode,
    utcnow_iso,
)
from app.services.collector_health import list_provider_health, load_all as load_collector_health
from app.core.rbac import get_current_username, require_admin, require_operator, require_permission
from app.core.env_file import (
    data_mode_from_env_map,
    env_updates_for_data_mode,
    env_updates_for_rigetti_credible_demo,
    read_env_file,
    sync_process_env,
    upsert_env_file,
)
from app.services.rigetti_demo import apply_rigetti_credible_fleet
from app.providers.credential_live import (
    build_live_adapter,
    catalog_spec,
    env_keys_to_persist,
    normalize_provider_id,
    persist_live_env,
    resolve_endpoint_url,
    resolve_token,
    stub_save,
    validate_live_credentials,
)
from app.jobs.telemetry_retention import retention_policy, run_telemetry_retention
from app.core.rbac_audit import rbac_audit_report
from app.providers.catalog import (
    CATALOG, BY_ID, upsert_stored, stored_configured, public_extra,
)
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
from app.providers.truth import provider_truth_label, truth_help, truth_status_title
from app.providers.live_harness import run_live_verification
from app.services.collector_dlq import list_failures as list_collector_dlq
from app.services.circuit_breaker import snapshot as circuit_snapshot
from app.facility.mqtt_boundary import mqtt_ingest_status
from app.core.deployment import deployment_profile
from app.core.env_profile import env_flag, is_production_profile
from app.core.safe_url import assert_safe_http_url

logger = logging.getLogger("admin")

router = APIRouter(prefix="/admin", tags=["Administration"])

class IbmTokenSchema(BaseModel):
    token: str = Field(..., min_length=8, max_length=4096)


class GenericCredentialSchema(BaseModel):
    provider_id: str = Field(..., min_length=1, max_length=64)
    token: Optional[str] = Field(None, max_length=4096)
    endpoint_url: Optional[str] = Field(None, max_length=2048)
    extra: Optional[Dict[str, Any]] = None

    @field_validator("provider_id")
    @classmethod
    def _norm_provider(cls, v: str) -> str:
        return (v or "").strip().lower()


class BackendCatalogPatch(BaseModel):
    owner: Optional[str] = Field(None, max_length=120)
    facility: Optional[str] = Field(None, max_length=120)
    tags: Optional[List[str]] = Field(None, max_length=32)

    @field_validator("tags")
    @classmethod
    def _cap_tags(cls, v: Optional[List[str]]) -> Optional[List[str]]:
        if v is None:
            return v
        if len(v) > 32:
            raise ValueError("At most 32 tags")
        return [str(t).strip()[:64] for t in v if str(t).strip()]


class BackendVisibilityPatch(BaseModel):
    is_hidden: bool


@router.get("/summary", response_model=DashboardSummaryResponse)
def get_dashboard_summary(db: Session = Depends(get_db), _: str = Depends(require_operator)):
    ensure_discovered(db)
    total_b = db.query(BackendModel).count()
    op_b = db.query(BackendModel).filter(BackendModel.operational_status == "ONLINE").count()
    un_b = total_b - op_b
    
    from sqlalchemy import func

    total_q = int(db.query(func.coalesce(func.sum(BackendModel.qubit_count), 0)).scalar() or 0)
    
    stale_calib = db.query(CalibrationSnapshotModel).filter(CalibrationSnapshotModel.freshness_status.in_(["Stale", "Unknown"])).count()
    active_alerts = db.query(AlertModel).filter(AlertModel.status == "ACTIVE").count()
    
    queued_jobs = db.query(JobRecordModel).filter(JobRecordModel.status == "QUEUED").count()

    return DashboardSummaryResponse(
        total_backends=total_b,
        operational_backends=op_b,
        unavailable_backends=un_b,
        total_qubits=total_q,
        stale_calibration_count=stale_calib,
        active_alerts_count=active_alerts,
        total_pending_jobs=queued_jobs,
        recent_collection_status="ONLINE"
    )

def _env_configured(env_key: Optional[str], extra_paths: Optional[list] = None) -> bool:
    from app.core.config import read_env_val

    if env_key and (read_env_val(env_key, "") or os.getenv(env_key, "")).strip():
        return True
    for path in extra_paths or []:
        if os.path.exists(os.path.expanduser(path)):
            return True
    return False


@router.get("/credentials")
def get_configured_credentials(_: str = Depends(require_operator)):
    """Catalog + configured flags. Never returns secret values."""
    live_flags = {
        "ibm_quantum": _env_configured("IBM_QUANTUM_TOKEN", ["~/.qiskit/qiskit-ibm.json"]),
        # Public QCS ISA needs no key; optional token still counts as configured.
        "rigetti_quantum": True,
        "ionq_quantum": _env_configured("IONQ_API_KEY"),
        "cdac_quantum": _env_configured("ONPREM_QPU_URL"),
    }
    providers = []
    payload = {}
    for item in CATALOG:
        pid = item["id"]
        configured = bool(live_flags.get(pid) or stored_configured(pid))
        truth = provider_truth_label(item, configured=configured)
        optional_cred = pid == "rigetti_quantum" or any(
            f.get("required") is False for f in item.get("fields") or []
        )
        entry = {
            **item,
            "is_configured": configured,
            "credential_optional": optional_cred,
            "adapter_status": "LIVE" if item["adapter"] == "live" else "STUB",
            "truth_label": truth,
            "truth_title": truth_status_title(truth, provider_id=pid),
            "truth_help": truth_help(truth, provider_id=pid),
            "public_fields": public_extra(pid, item["fields"]),
        }
        if pid == "cdac_quantum":
            entry["endpoint_url"] = settings.ONPREM_QPU_URL or public_extra(pid, item["fields"]).get("endpoint_url", "")
        providers.append(entry)
        payload[pid] = {
            "name": item["name"],
            "is_configured": configured,
            "credential_type": item["credential_type"],
            "adapter_status": entry["adapter_status"],
        }
    payload["providers"] = providers
    return payload

def _env_credential_write_allowed() -> bool:
    # Prod defaults OFF; lab defaults ON for convenience unless explicitly set.
    return env_flag("ALLOW_ENV_CREDENTIAL_WRITE", default=not is_production_profile())


def _after_live_credentials_saved(db: Session, provider_id: str) -> dict:
    """Register vendor backends and keep hybrid demo collecting live for this provider."""
    from app.core.cache import invalidate_operational_cache
    from app.core.hybrid_demo import ensure_demo_live_provider, hybrid_demo_enabled
    from app.discovery.hardware_discovery import HardwareDiscoveryEngine

    norm = normalize_provider_id(provider_id)
    hybrid_note = None
    if hybrid_demo_enabled():
        merged = ensure_demo_live_provider(norm)
        _update_env_file("DEMO_LIVE_PROVIDERS", ",".join(merged))
        hybrid_note = f"Hybrid demo: live collection enabled for {', '.join(merged)}."
    discovery = {}
    try:
        discovery = HardwareDiscoveryEngine.run_auto_discovery(db, trigger_type="credential_save")
    except Exception as exc:
        logger.warning("Post-credential auto-discovery failed: %s", exc)
        discovery = {"status": "ERROR", "error": str(exc)}
    invalidate_operational_cache()
    return {"hybrid_note": hybrid_note, "discovery": discovery}


def _update_env_file(key: str, value: str):
    if not _env_credential_write_allowed():
        return
    env_path = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), ".env")
    if not os.path.exists(env_path):
        env_path = ".env"
    try:
        lines = []
        found = False
        if os.path.exists(env_path):
            with open(env_path, "r", encoding="utf-8") as f:
                for line in f:
                    if line.strip().startswith(f"{key}="):
                        lines.append(f"{key}={value}\n")
                        found = True
                    else:
                        lines.append(line)
        if not found:
            lines.append(f"{key}={value}\n")
        with open(env_path, "w", encoding="utf-8") as f:
            f.writelines(lines)
    except Exception as e:
        logger.warning("Failed to update .env: %s", e)

@router.get("/rbac-audit")
def get_rbac_audit(_: str = Depends(require_admin)):
    return rbac_audit_report()


@router.get("/adapters/verification")
def get_adapter_verification(_: str = Depends(require_operator)):
    return {
        "results": run_live_verification(),
        "note": "Providers without required credentials are skipped. Rigetti public QCS is always probed.",
    }


@router.get("/collector-dlq")
def get_collector_dlq(limit: int = 50, _: str = Depends(require_admin)):
    return {
        "failures": list_collector_dlq(limit=limit),
        "circuit_breakers": circuit_snapshot(),
    }


@router.get("/facility/mqtt-status")
def get_facility_mqtt_status(_: str = Depends(require_admin)):
    return mqtt_ingest_status()


@router.post("/ibm-token")
def save_ibm_token(
    data: IbmTokenSchema,
    db: Session = Depends(get_db),
    _: str = Depends(require_admin),
):
    token = data.token.strip()
    if not token:
        raise HTTPException(status_code=400, detail="IBM Quantum API Token cannot be empty.")

    adapter = IBMProviderAdapter(api_token=token)
    if not adapter.is_authenticated:
        raise HTTPException(status_code=400, detail="Invalid IBM Quantum API Token or authentication failed.")

    os.environ["IBM_QUANTUM_TOKEN"] = token
    _update_env_file("IBM_QUANTUM_TOKEN", token)

    # Synchronize live telemetry
    collector = TelemetryCollector(db, provider_adapter=adapter)
    collector.run_full_collection_cycle()

    backends = adapter.discover_backends()
    names = ", ".join(b.get("backend_name") or b.get("backend_id", "") for b in backends)
    post = _after_live_credentials_saved(db, "ibm_quantum")
    msg = (
        f"IBM Quantum authenticated. Discovered {len(backends)} QPU(s){f' ({names})' if names else ''}."
        if backends
        else "IBM Quantum authenticated. Discovery returned 0 backends for this account."
    )
    if post.get("hybrid_note"):
        msg = f"{msg} {post['hybrid_note']}"
    return {
        "status": "SUCCESS",
        "discovered": len(backends),
        "message": msg,
        "post_save": post,
    }

@router.post("/credentials")
def save_provider_credentials(
    data: GenericCredentialSchema,
    db: Session = Depends(get_db),
    _: str = Depends(require_admin),
):
    """Saves API tokens or endpoints for any quantum hardware provider and synchronizes telemetry."""
    prov = normalize_provider_id(data.provider_id)
    spec = catalog_spec(prov)
    if not spec:
        raise HTTPException(status_code=400, detail=f"Unknown provider: {data.provider_id}")

    token = resolve_token(prov, data.token)
    url = resolve_endpoint_url(prov, data.endpoint_url)
    if url:
        url = assert_safe_http_url(url, allow_loopback=not is_production_profile())

    if spec.get("adapter") != "live":
        if url:
            url = assert_safe_http_url(url, allow_loopback=not is_production_profile())
        return stub_save(prov, token, url, data.extra)

    validate_live_credentials(prov, token, url)
    persist_live_env(prov, token, url)
    upsert_stored(prov, token or None, url or None, data.extra)
    for key, val in env_keys_to_persist(prov, token, url):
        _update_env_file(key, val)

    adapter = build_live_adapter(prov, token, url)
    if not adapter:
        raise HTTPException(status_code=400, detail=f"Live adapter for '{prov}' is not wired.")

    collector = TelemetryCollector(db, provider_adapter=adapter)
    collector.run_full_collection_cycle()

    backends = adapter.discover_backends() or []
    backend_ids = [b.get("backend_id") for b in backends if b.get("backend_id")]
    names = ", ".join(b.get("backend_name") or b.get("backend_id", "") for b in backends)
    if backends:
        msg = f"Credentials saved. Discovered {len(backends)} backend(s){f' ({names})' if names else ''}."
    else:
        msg = "Credentials saved. Discovery returned 0 backends from the vendor (empty catalog or controller unreachable)."
    post = _after_live_credentials_saved(db, prov)
    if post.get("hybrid_note"):
        msg = f"{msg} {post['hybrid_note']}"
    return {
        "status": "SUCCESS",
        "provider_id": prov,
        "discovered": len(backends),
        "backend_ids": backend_ids,
        "message": msg,
        "post_save": post,
    }

@router.get("/data-sources", response_model=List[ProviderResponse])
def get_data_sources(db: Session = Depends(get_db), _: str = Depends(require_admin)):
    return db.query(ProviderModel).all()

@router.get("/retention/policy")
def get_retention_policy(_: str = Depends(require_admin)):
    return retention_policy()


@router.post("/retention/run")
def run_retention_job(
    db: Session = Depends(get_db),
    _: str = Depends(require_admin),
):
    deleted = run_telemetry_retention(db)
    return {"status": "SUCCESS", "deleted_rows": deleted, "policy": retention_policy()}


@router.get("/scheduler-status")
def get_scheduler_status(db: Session = Depends(get_db), _: str = Depends(require_admin)):
    from app.scheduling.neutral_driver import scheduler_snapshot

    return scheduler_snapshot(db)


@router.get("/collection-schedules")
def get_schedules(db: Session = Depends(get_db), _: str = Depends(require_admin)):
    schedules = db.query(CollectionScheduleModel).all()
    if not schedules:
        defaults = [
            {"category": "Backend status", "interval_seconds": 120, "enabled": True},
            {"category": "Queue information", "interval_seconds": 60, "enabled": True},
            {"category": "Backend properties", "interval_seconds": 600, "enabled": True},
            {"category": "Calibration information", "interval_seconds": 600, "enabled": True},
            {"category": "Connectivity/configuration", "interval_seconds": 3600, "enabled": True},
            {"category": "Job status", "interval_seconds": 30, "enabled": True}
        ]
        for d in defaults:
            db.add(CollectionScheduleModel(**d))
        db.commit()
        schedules = db.query(CollectionScheduleModel).all()
    return schedules

@router.put("/collection-schedules")
def update_schedule(
    s: ScheduleUpdateSchema,
    db: Session = Depends(get_db),
    _: str = Depends(require_admin),
):
    sched = db.query(CollectionScheduleModel).filter(CollectionScheduleModel.category == s.category).first()
    if not sched:
        sched = CollectionScheduleModel(category=s.category, interval_seconds=s.interval_seconds, enabled=s.enabled)
        db.add(sched)
    else:
        sched.interval_seconds = s.interval_seconds
        sched.enabled = s.enabled
    db.commit()
    return {"message": "Schedule updated successfully", "category": s.category}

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

@router.patch("/backends/{backend_id}/catalog")
def patch_backend_catalog(
    backend_id: str,
    body: BackendCatalogPatch,
    db: Session = Depends(get_db),
    _: str = Depends(require_admin),
    actor: str = Depends(get_current_username),
):
    """Update operator catalogue fields (owner, facility, tags) for a backend."""
    backend = db.query(BackendModel).filter(BackendModel.backend_id == backend_id).first()
    if not backend:
        raise HTTPException(status_code=404, detail="Backend not found")
    from app.services.backend_catalog import get_catalog_entry, upsert_catalog

    upsert_catalog(
        backend_id,
        owner=body.owner,
        facility=body.facility,
        tags=body.tags,
        actor=actor,
    )
    from app.core.cache import invalidate_operational_cache

    invalidate_operational_cache()
    meta = get_catalog_entry(backend_id, provider_id=backend.provider_id)
    return {"backend_id": backend_id, **meta}


@router.patch("/backends/{backend_id}/visibility")
def patch_backend_visibility(
    backend_id: str,
    body: BackendVisibilityPatch,
    db: Session = Depends(get_db),
    _: str = Depends(require_admin),
):
    """Hide or show a backend on operator fleet surfaces and evidence exports."""
    backend = db.query(BackendModel).filter(BackendModel.backend_id == backend_id).first()
    if not backend:
        raise HTTPException(status_code=404, detail="Backend not found")
    backend.is_hidden = body.is_hidden
    db.commit()
    db.refresh(backend)
    from app.core.cache import invalidate_operational_cache

    invalidate_operational_cache()
    return {
        "backend_id": backend.backend_id,
        "is_hidden": backend.is_hidden,
        "status": "SUCCESS",
    }


@router.get("/collector-health")
def get_collector_health(_: str = Depends(require_admin)):
    """Per-provider collection status, duration, errors, last success."""
    blob = load_collector_health()
    return {
        "updated_at": blob.get("updated_at"),
        "providers": list_provider_health(),
    }


@router.get("/collector-executions")
def get_collector_executions(
    limit: int = 50,
    provider_id: str | None = None,
    since: str | None = None,
    until: str | None = None,
    status: str | None = None,
    _: str = Depends(require_admin),
):
    from app.services.collector_executions import list_executions

    return {
        "executions": list_executions(
            limit=limit,
            provider_id=provider_id or None,
            since=since,
            until=until,
            status=status,
        )
    }


@router.get("/app-logs")
def get_app_structured_logs(
    limit: int = 100,
    q: str | None = None,
    request_id: str | None = None,
    backend_id: str | None = None,
    provider_id: str | None = None,
    severity: str | None = None,
    service: str | None = None,
    since: str | None = None,
    until: str | None = None,
    _: str = Depends(require_admin),
):
    from app.core.app_structured_log import search_app_logs

    return {
        "events": search_app_logs(
            limit=limit,
            q=q,
            request_id=request_id,
            backend_id=backend_id,
            provider_id=provider_id,
            severity=severity,
            service=service,
            since=since,
            until=until,
        )
    }


@router.get("/ingestion-quality")
def get_ingestion_quality(
    limit: int = 30,
    provider_id: str | None = None,
    since: str | None = None,
    until: str | None = None,
    _: str = Depends(require_admin),
):
    from app.services.ingestion_quality import list_quality

    return {
        "reports": list_quality(
            limit=limit,
            provider_id=provider_id or None,
            since=since,
            until=until,
        )
    }


@router.get("/audit-log")
def get_audit_log(
    limit: int = 100,
    action: str | None = None,
    actor: str | None = None,
    resource_id: str | None = None,
    q: str | None = None,
    _: str = Depends(require_admin),
):
    from app.core.audit_log import search_audit

    return {"events": search_audit(limit=limit, action=action, actor=actor, resource_id=resource_id, q=q)}


@router.get("/deployment/profile")
def get_deployment_profile(_: str = Depends(require_operator)):
    """On-prem / air-gap vs connected deployment capabilities."""
    return deployment_profile()


@router.get("/provenance")
def get_platform_provenance(db: Session = Depends(get_db), _: str = Depends(require_operator)):
    """Platform-wide data lineage: mock flag, DB mode, collectors, latest measurement."""
    ensure_discovered(db)
    from sqlalchemy.orm import load_only

    from app.services.fleet_visibility import fleet_backends_query

    backends = fleet_backends_query(db).options(
        load_only(
            BackendModel.backend_id,
            BackendModel.provider_id,
            BackendModel.operational_status,
        )
    ).all()
    live_ids = [b.backend_id for b in backends]
    latest = (
        db.query(BackendTelemetryModel)
        .order_by(BackendTelemetryModel.timestamp.desc())
        .first()
    )
    mock_enabled = settings.ENABLE_MOCK_DATA
    return {
        "generated_at": utcnow_iso(),
        "project_name": settings.PROJECT_NAME,
        "version": settings.VERSION,
        "enable_mock_data": mock_enabled,
        "database_storage": database_storage_mode(settings.DATABASE_URL),
        "platform_data_mode": platform_data_mode(mock_enabled, bool(live_ids)),
        "backend_counts": {
            "total": len(backends),
            "simulated_catalog_ids": sum(1 for b in backends if b.backend_id in MOCK_BACKEND_IDS),
            "non_mock_ids": len(live_ids),
        },
        "latest_backend_telemetry": {
            "backend_id": latest.backend_id if latest else None,
            "telemetry_source": latest.telemetry_source if latest else None,
            "collected_at": latest.timestamp.isoformat() if latest and latest.timestamp else None,
            "data_quality": latest.data_quality if latest else None,
        },
        "collectors": list_provider_health(),
        "disclaimer": (
            "simulated:* telemetry is not vendor QPU measurement; "
            "live:* is from provider APIs when credentials and discovery succeed."
        ),
    }


@router.post("/auto-discover")
def trigger_hardware_auto_discovery(db: Session = Depends(get_db), _: str = Depends(require_admin)):
    """Triggers autonomous hardware and environment discovery."""
    from app.discovery.hardware_discovery import HardwareDiscoveryEngine
    result = HardwareDiscoveryEngine.run_auto_discovery(db)
    return result


@router.post("/run-collection")
def trigger_collection_run(
    request: Request,
    db: Session = Depends(get_db),
    _: str = Depends(require_admin),
):
    """Manual full fleet collection (same as auto-discover)."""
    from app.core.log_context import collector_trigger_ctx
    from app.discovery.hardware_discovery import HardwareDiscoveryEngine
    from app.core.request_id import request_id_for

    request_id_ctx = request_id_for(request)
    from app.core import log_context

    log_context.request_id_ctx.set(request_id_ctx)
    tok = collector_trigger_ctx.set("manual")
    try:
        return HardwareDiscoveryEngine.run_auto_discovery(db, trigger_type="manual")
    finally:
        collector_trigger_ctx.reset(tok)


@router.delete("/collector-dlq")
def purge_collector_dlq(_: str = Depends(require_admin)):
    """Clear persisted collector failure log (local JSONL)."""
    from app.services.collector_dlq import purge_failures

    n = purge_failures()
    return {"status": "SUCCESS", "entries_removed": n}


class PlatformDataModeUpdate(BaseModel):
    mode: Literal["demo", "live"]
    apply_fleet: bool = True


def _repo_root() -> Path:
    return Path(__file__).resolve().parents[2]


def _sync_process_env_for_mode(mode: str) -> None:
    from app.core.env_file import sync_process_env

    sync_process_env(env_updates_for_data_mode(mode))


def _run_fleet_script_for_mode(mode: str) -> dict:
    root = _repo_root()
    py = sys.executable
    run_env = {**os.environ, **env_updates_for_data_mode(mode)}
    if mode == "demo":
        steps: List[tuple[str, List[str]]] = [
            ("refresh_demo_fleet", [py, str(root / "scripts" / "refresh_demo_fleet.py"), "--force"]),
            ("enrich_demo_telemetry", [py, str(root / "scripts" / "enrich_local_demo_telemetry.py")]),
        ]
    else:
        steps = [
            ("ingest_live_fleet", [py, str(root / "scripts" / "ingest_live_fleet.py"), "--purge-mock-catalog"]),
        ]
    results: Dict[str, Any] = {}
    try:
        for step_name, cmd in steps:
            proc = subprocess.run(
                cmd,
                cwd=str(root),
                env=run_env,
                capture_output=True,
                text=True,
                timeout=600,
                check=False,
            )
            step_ok = proc.returncode == 0
            results[step_name] = {
                "ok": step_ok,
                "returncode": proc.returncode,
                "stderr_tail": (proc.stderr or "")[-800:],
                "stdout_tail": (proc.stdout or "")[-800:],
            }
            if not step_ok:
                results["ok"] = False
                results["failed_step"] = step_name
                return results
        results["ok"] = True
        return results
    except subprocess.TimeoutExpired:
        return {"ok": False, "error": "fleet_script_timeout"}
    except OSError as exc:
        return {"ok": False, "error": str(exc)[:200]}


def _mock_fleet_snapshot(db: Session) -> Dict[str, Any]:
    rows = db.query(BackendModel.backend_id).filter(BackendModel.backend_id.in_(MOCK_BACKEND_IDS)).all()
    present = {r[0] for r in rows}
    missing = sorted(MOCK_BACKEND_IDS - present)
    return {
        "mock_catalog_expected": len(MOCK_BACKEND_IDS),
        "mock_catalog_present": len(present),
        "mock_backend_ids": sorted(present),
        "mock_backend_ids_missing": missing,
        "mock_catalog_complete": not missing,
    }


@router.get("/platform-data-mode")
def get_platform_data_mode(
    db: Session = Depends(get_db),
    _: str = Depends(require_permission("platform:manage")),
):
    """Current demo vs live data mode (from .env; affects fleet queries and mock catalog)."""
    env = read_env_file()
    mode = data_mode_from_env_map(env)
    return {
        "mode": mode,
        "enable_mock_data": settings.ENABLE_MOCK_DATA,
        "hybrid_demo_enabled": (env.get("HYBRID_DEMO_ENABLED") or "").lower() in ("1", "true", "yes", "on"),
        "demo_live_providers": env.get("DEMO_LIVE_PROVIDERS") or "",
        "env_path": str(_repo_root() / ".env"),
        "fleet": _mock_fleet_snapshot(db),
    }


@router.patch("/platform-data-mode")
def patch_platform_data_mode(
    body: PlatformDataModeUpdate,
    db: Session = Depends(get_db),
    _: str = Depends(require_permission("platform:manage")),
):
    """Switch demo (mock catalog) vs live-only fleet; optionally refresh fleet in the database."""
    from app.core.cache import invalidate_operational_cache

    mode = body.mode.strip().lower()
    if mode not in ("demo", "live"):
        raise HTTPException(status_code=400, detail="mode must be demo or live")
    updates = env_updates_for_data_mode(mode)
    upsert_env_file(updates)
    _sync_process_env_for_mode(mode)
    fleet_result = None
    if body.apply_fleet:
        fleet_result = _run_fleet_script_for_mode(mode)
    invalidate_operational_cache()
    fleet_snapshot = _mock_fleet_snapshot(db)
    return {
        "mode": mode,
        "enable_mock_data": data_mode_from_env_map() == "demo",
        "fleet_apply": fleet_result,
        "fleet": fleet_snapshot,
        "message": (
            "Demo mode enables the mock catalog and hybrid demo providers in .env."
            if mode == "demo"
            else "Live mode disables mock data; fleet listing excludes simulated catalog backends."
        ),
    }


class RigettiDemoApplyBody(BaseModel):
    apply_fleet: bool = True


@router.post("/demo-profiles/rigetti-108q/apply")
def apply_rigetti_demo_profile(
    body: RigettiDemoApplyBody,
    db: Session = Depends(get_db),
    _: str = Depends(require_permission("platform:manage")),
):
    """Rigetti credible external demo: hybrid live QCS ISA only, mock off; optional fleet purge."""
    from app.core.cache import invalidate_operational_cache

    updates = env_updates_for_rigetti_credible_demo()
    upsert_env_file(updates)
    sync_process_env(updates)
    fleet_result = None
    if body.apply_fleet:
        fleet_result = apply_rigetti_credible_fleet(db)
    invalidate_operational_cache()
    backends = [r[0] for r in db.query(BackendModel.backend_id).all()]
    return {
        "profile": "rigetti_108q_credible",
        "env": updates,
        "fleet_apply": fleet_result,
        "backends": backends,
        "message": (
            "Rigetti-only credible demo: ENABLE_MOCK_DATA=false, live QCS ISA poll. "
            "Queue/jobs on Cepheus stay empty — QCS public OpenAPI limit."
        ),
    }
