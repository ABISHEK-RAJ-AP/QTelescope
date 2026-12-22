import logging
import datetime
from typing import Optional

from sqlalchemy.orm import Session
from app.normalizers.telemetry_normalizer import TelemetryNormalizer
from app.monitoring.freshness import CalibrationFreshnessMonitor
from app.alerts.alert_engine import AlertEngine
from app.alerts.frequency_history import attach_frequency_history
from app.alerts.rule_eval import (
    coherence_thresholds,
    effective_thresholds,
    load_rules,
    rule_severity,
)
from app.core.provenance import infer_collection_lineage
from app.models.entities import (
    ProviderModel, BackendModel, QubitModel, GateModel, ConnectivityEdgeModel,
    BackendTelemetryModel, QubitTelemetryModel, GateTelemetryModel,
    CalibrationSnapshotModel, JobRecordModel, AlertModel
)
from app.services.backend_purge import purge_backend

from app.core.timeutil import utcnow

logger = logging.getLogger(__name__)

class TelemetryCollector:
    """
    Coordinates data collection from provider adapters, runs normalizers,
    computes freshness and health, checks alert rules, and persists multi-hardware telemetry.
    """
    def __init__(self, db: Session, provider_adapter):
        if provider_adapter is None:
            raise ValueError("provider_adapter is required — refusing implicit IBM default")
        self.db = db
        self.adapter = provider_adapter

    def _resolve_provider(self) -> tuple[str, str, str]:
        """Return (provider_id, provider_name, provider_type). Requires adapter.provider_id (C-12)."""
        pid = getattr(self.adapter, "provider_id", None)
        if not pid:
            raise ValueError(
                "adapter must set provider_id — refusing class-name provider inference (C-12)"
            )
        from app.providers.catalog import catalog_by_id

        row = catalog_by_id(str(pid))
        if row:
            return (
                str(pid),
                str(row.get("name") or pid),
                str(row.get("type") or row.get("modality") or "custom"),
            )
        return (str(pid), str(pid), "custom")

    def run_full_collection_cycle(self):
        prov_id, prov_name, prov_type = self._resolve_provider()

        # 1. Ensure Provider record
        provider = self.db.query(ProviderModel).filter(ProviderModel.provider_id == prov_id).first()
        if not provider:
            provider = ProviderModel(
                provider_id=prov_id,
                provider_name=prov_name,
                provider_type=prov_type,
                status="active"
            )
            self.db.add(provider)
            self.db.commit()

        # 2. Backend Discovery
        backends = self.adapter.discover_backends()
        if hasattr(self.adapter, "lineage_mode"):
            lineage = self.adapter.lineage_mode()
            if lineage == "stub" and backends:
                lineage = infer_collection_lineage(backends)
        else:
            lineage = infer_collection_lineage(backends)
        self._last_lineage = lineage
        for b in backends:
            modality = b.get("qpu_modality") or ("trapped_ion" if "ionq" in b["backend_id"] else ("simulator" if b["backend_type"] == "simulator" else "superconducting"))
            topology = b.get("topology_type") or ("all_to_all" if modality == "trapped_ion" else "fixed_graph")

            existing = self.db.query(BackendModel).filter(BackendModel.backend_id == b["backend_id"]).first()
            if not existing:
                backend_record = BackendModel(
                    backend_id=b["backend_id"],
                    provider_id=prov_id,
                    backend_name=b["backend_name"],
                    backend_type=b["backend_type"],
                    qpu_modality=modality,
                    topology_type=topology,
                    qubit_count=b["qubit_count"],
                    operational_status=b["operational_status"],
                    status_message=b.get("status_message"),
                    configuration_version=b.get("configuration_version"),
                    quantum_volume=b.get("quantum_volume"),
                    clops=b.get("clops"),
                    basis_gates=b.get("basis_gates"),
                    modality_extensions=b.get("modality_extensions")
                )
                self.db.add(backend_record)
                self.db.commit()
                
                for q_idx in range(b["qubit_count"]):
                    self.db.add(QubitModel(
                        qubit_id=f"{b['backend_id']}_Q{q_idx}",
                        backend_id=b["backend_id"],
                        qubit_index=q_idx,
                        status="UNKNOWN",
                    ))
                self.db.commit()
                
                # Seed topology edges (replace — rediscovery must not duplicate edge_id)
                edges = self.adapter.get_connectivity(b["backend_id"])
                self.db.query(ConnectivityEdgeModel).filter(
                    ConnectivityEdgeModel.backend_id == b["backend_id"]
                ).delete(synchronize_session=False)
                for e in edges:
                    if "qubits" in e and len(e["qubits"]) >= 2:
                        q_src, q_tgt = e["qubits"][0], e["qubits"][1]
                    else:
                        q_src = e.get("source_qubit", 0)
                        q_tgt = e.get("target_qubit", 1)

                    edge_key = e.get("edge_id", f"{b['backend_id']}_{q_src}_{q_tgt}")
                    self.db.add(ConnectivityEdgeModel(
                        edge_id=edge_key,
                        backend_id=b["backend_id"],
                        source_qubit=q_src,
                        target_qubit=q_tgt
                    ))
                self.db.commit()

        # Prune only when discovery returned ids (empty discovery must not wipe inventory)
        discovered_ids = [b["backend_id"] for b in backends]
        if discovered_ids:
            stale_backends = self.db.query(BackendModel).filter(
                BackendModel.provider_id == prov_id,
                ~BackendModel.backend_id.in_(discovered_ids),
            ).all()
            for sb in stale_backends:
                purge_backend(self.db, sb.backend_id)
            self.db.commit()

        # 3. Collect Telemetry for discovered Backends
        cycle_new_alerts: list = []
        for b in backends:
            backend_id = b["backend_id"]
            status_raw = self.adapter.get_backend_status(backend_id)
            status_norm = TelemetryNormalizer.normalize_backend_status(
                status_raw, provider_id=prov_id, lineage=lineage
            )
            age_hrs: Optional[float] = None
            freshness = "Unknown"
            self.db.add(BackendTelemetryModel(**status_norm))
            backend_row = self.db.query(BackendModel).filter(BackendModel.backend_id == backend_id).first()
            if backend_row:
                op = b.get("operational_status")
                if op:
                    backend_row.operational_status = str(op)
                elif status_norm.get("operational") is False:
                    backend_row.operational_status = "OFFLINE"
                msg = status_raw.get("status_message") or b.get("status_message")
                if msg:
                    backend_row.status_message = str(msg)

            # Backend Properties & Calibration
            props_raw = self.adapter.get_backend_properties(backend_id) or {}
            calib_raw = props_raw.get("calibration_timestamp")
            calib_time = None
            if calib_raw is not None:
                if isinstance(calib_raw, datetime.datetime):
                    calib_time = calib_raw
                elif isinstance(calib_raw, str) and calib_raw.strip():
                    try:
                        calib_time = datetime.datetime.fromisoformat(
                            calib_raw.replace("Z", "+00:00")
                        )
                    except ValueError:
                        calib_time = None

            if calib_time is not None:
                age_hrs, freshness = CalibrationFreshnessMonitor.calculate_freshness(calib_time)
                from sqlalchemy import func

                q_latest = self.db.query(func.max(QubitTelemetryModel.timestamp)).filter(
                    QubitTelemetryModel.backend_id == backend_id
                ).scalar()
                if q_latest:
                    q_naive = q_latest.replace(tzinfo=None) if getattr(q_latest, "tzinfo", None) else q_latest
                    now_naive = utcnow().replace(tzinfo=None) if utcnow().tzinfo else utcnow()
                    tel_age_h = max(0.0, (now_naive - q_naive).total_seconds() / 3600.0)
                    if tel_age_h > 12 and freshness in ("Fresh", "Recent", "Aging"):
                        freshness = "Stale"
                    elif tel_age_h > 3 and freshness == "Fresh":
                        freshness = "Aging"

                calib_snap = CalibrationSnapshotModel(
                    timestamp=utcnow(),
                    backend_id=backend_id,
                    calibration_timestamp=calib_time,
                    calibration_identifier=props_raw.get(
                        "calibration_identifier", f"calib_{backend_id}"
                    ),
                    calibration_age=float(age_hrs if age_hrs is not None else 0.0),
                    freshness_status=freshness,
                    metrics_summary={
                        "qubits_count": len(props_raw.get("qubits", [])),
                        "fridge_temperature_mK": (props_raw.get("general_properties") or {}).get(
                            "fridge_temperature_mK"
                        ),
                    },
                )
                self.db.add(calib_snap)

            qubits_norm = []
            gates_norm = []
            for q_raw in props_raw.get("qubits", []):
                q_norm = TelemetryNormalizer.normalize_qubit_metric(q_raw, backend_id)
                self.db.add(QubitTelemetryModel(**q_norm))
                qubits_norm.append(q_norm)
                
                # Update QubitModel with latest modality_metrics
                if q_norm.get("modality_metrics"):
                    q_entity = self.db.query(QubitModel).filter(
                        QubitModel.backend_id == backend_id,
                        QubitModel.qubit_index == q_norm["qubit_index"]
                    ).first()
                    if q_entity:
                        q_entity.modality_metrics = q_norm["modality_metrics"]

            for g_raw in props_raw.get("gates", []):
                g_norm = TelemetryNormalizer.normalize_gate_metric(g_raw, backend_id)
                self.db.add(GateTelemetryModel(**g_norm))
                gates_norm.append(g_norm)

            valid_job_fields = {"job_id", "backend_id", "status", "submitted_at", "started_at", "completed_at", "runtime", "failure_reason", "calibration_identifier", "tags", "created_at"}
            jobs_raw = self.adapter.get_jobs(backend_id, limit=8)
            for j_raw in jobs_raw:
                job_data = {k: v for k, v in j_raw.items() if k in valid_job_fields}
                for date_key in ["submitted_at", "started_at", "completed_at", "created_at"]:
                    val = job_data.get(date_key)
                    if isinstance(val, str):
                        try:
                            val = datetime.datetime.fromisoformat(val.replace("Z", "+00:00"))
                        except ValueError:
                            job_data.pop(date_key, None)
                            continue
                    if isinstance(val, datetime.datetime):
                        # The database stores naive UTC, including on SQLite.
                        job_data[date_key] = (
                            val.astimezone(datetime.timezone.utc).replace(tzinfo=None) if val.tzinfo else val
                        )

                if not job_data.get("submitted_at"):
                    continue

                existing_job = self.db.query(JobRecordModel).filter(JobRecordModel.job_id == job_data["job_id"]).first()
                if not existing_job:
                    self.db.add(JobRecordModel(**job_data))
                else:
                    existing_job.status = job_data.get("status", existing_job.status)
                    for field in ("started_at", "completed_at", "runtime", "failure_reason"):
                        if job_data.get(field) is not None:
                            setattr(existing_job, field, job_data[field])


            # Check Alert Rules
            active_alerts = (
                self.db.query(AlertModel)
                .filter(AlertModel.status.in_(["ACTIVE", "ACKNOWLEDGED"]))
                .all()
            )
            backend_row = (
                self.db.query(BackendModel).filter(BackendModel.backend_id == backend_id).first()
            )
            modality = backend_row.qpu_modality if backend_row else None
            backend_type = backend_row.backend_type if backend_row else None
            from app.alerts.rule_backend import ensure_backend_rules, list_backend_rules

            ensure_backend_rules(self.db, backend_id)
            rules_dict = load_rules(self.db, backend_id)
            rules_list = list_backend_rules(self.db, backend_id)
            coh = coherence_thresholds(rules_dict, modality, backend_type)
            eff = effective_thresholds(rules_dict, modality, backend_type)
            edge_rows = (
                self.db.query(ConnectivityEdgeModel)
                .filter(ConnectivityEdgeModel.backend_id == backend_id)
                .all()
            )
            coupling_edges = [
                {"source_qubit": e.source_qubit, "target_qubit": e.target_qubit}
                for e in edge_rows
            ]
            wait_s = status_norm.get("estimated_wait_time")
            attach_frequency_history(self.db, backend_id, qubits_norm)
            triggered = AlertEngine.evaluate_telemetry(
                backend_id=backend_id,
                operational=status_norm["operational"],
                pending_jobs=status_norm["pending_jobs"],
                calibration_freshness=freshness,
                calibration_age_hours=float(age_hrs) if age_hrs is not None else None,
                qubits_telemetry=qubits_norm,
                gates_telemetry=gates_norm,
                coupling_edges=coupling_edges,
                estimated_wait_s=float(wait_s) if wait_s is not None else None,
                existing_active_alerts=active_alerts,
                rules=rules_list,
                coherence=coh,
                queue_threshold=float(eff["queue_jobs"]),
                calibration_age_threshold=float(eff["calibration_age_hours"]),
                readout_error_threshold=float(eff["readout_error"]),
            )
            for new_alt in triggered:
                self.db.add(new_alt)
                cycle_new_alerts.append(new_alt)

            AlertEngine.resolve_recovered_alerts(
                backend_id=backend_id,
                operational=status_norm["operational"],
                pending_jobs=status_norm["pending_jobs"],
                calibration_freshness=freshness,
                calibration_age_hours=float(age_hrs) if age_hrs is not None else None,
                qubits_telemetry=qubits_norm,
                gates_telemetry=gates_norm,
                coupling_edges=coupling_edges,
                estimated_wait_s=float(wait_s) if wait_s is not None else None,
                open_alerts=active_alerts,
                rules=rules_list,
                coherence=coh,
                queue_threshold=float(eff["queue_jobs"]),
                calibration_age_threshold=float(eff["calibration_age_hours"]),
                readout_error_threshold=float(eff["readout_error"]),
            )

        try:
            from app.services.alert_dedupe import dedupe_open_alerts

            deduped = dedupe_open_alerts(self.db)
        except Exception:
            deduped = 0

        self.db.commit()
        # Only after commit, so a rolled-back cycle never notifies about alerts that do not exist.
        from app.services.alert_notifier import dispatch_async

        dispatch_async([x for x in cycle_new_alerts if getattr(x, "status", "ACTIVE") == "ACTIVE"])
        self._last_cycle_stats = {
            "backends_processed": len(backends),
            "backend_telemetry_rows": len(backends),
            "calibration_snapshots": len(backends),
            "alerts_deduped": deduped,
            "provider_id": prov_id,
        }
        try:
            from app.core.cache import invalidate_operational_cache

            invalidate_operational_cache()
        except Exception:
            logger.warning("Operational cache invalidation failed after collection", exc_info=True)
        try:
            from app.services.incident_service import sync_incidents_from_alerts
            sync_incidents_from_alerts(self.db)
        except Exception:
            logger.warning("Incident sync from alerts failed after collection", exc_info=True)
