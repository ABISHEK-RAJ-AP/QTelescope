# 09 — Database schema and integrity

Engine observed: SQLite file `data/qtelescope.db`, 37 tables, opened `mode=ro`. ORM source: `app/models/entities.py`, `app/models/development.py`. Migrations: `apply_schema` (Alembic plus `create_all`) in `app/core/schema.py`.

## Telemetry tables (entities)

| Table | Role | Measurement time vs ingest |
| --- | --- | --- |
| providers | catalog row, `config_json` | `created_at` ingest |
| backends | identity, modality, qubit_count, operational_status, basis_gates JSON, modality_extensions JSON | `updated_at` ingest. No vendor measurement clock |
| qubits | index and modality_metrics | no time column |
| gates | names | no time |
| connectivity_edges | source_qubit, target_qubit | no time |
| backend_telemetry | operational, pending_jobs, estimated_wait_time, telemetry_source, data_quality | `timestamp` default utcnow = ingest |
| qubit_telemetry | t1, t2, frequency, readout_error, modality_metrics, data_quality | `timestamp` ingest; `source_timestamp` intended measurement. **Observed equal on every row** |
| gate_telemetry | gate_error, gate_duration, qubits JSON | same pair of timestamps |
| calibration_snapshots | calibration_timestamp, calibration_age, freshness_status, metrics_summary | `timestamp` ingest vs `calibration_timestamp` vendor or fallback |
| job_records | status, submitted/started/completed, runtime, failure_reason | provider times if the adapter sent them; mock fills them |
| alerts, incidents, incident_alerts | operations | detection times |
| alert_rules | threshold_value, operator, metric_name, optional backend_id | admin editable |
| evidence_snapshots | hashes and file path | package provenance JSON |
| collection_schedules | interval_seconds, last_run | scheduler |
| user_accounts, audit_events | identity and audit | not metrics |

Development and governance tables (projects, circuits, simulation_jobs, workloads, submissions, dispatch_attempts, meter_samples, pools) support the studio and governance API. `meter_samples` is the one table that **names** `source_time` and `ingested_at` separately. Qubit telemetry does not follow that pattern in practice.

## Integrity answers

| Question | Finding |
| --- | --- |
| Raw provider body retained? | No column. Closest: modality JSON and evidence zip provenance. |
| Normalized values overwrite originals? | Yes. Only scaled or clamped floats are inserted. |
| Calibration snapshots immutable? | No update path was fully traced. New polls insert new snapshot rows when a timestamp exists. They do not replace qubit history in place; history appends. |
| Source units stored? | No unit column on qubit_telemetry. |
| Formula version on the row? | No. `HEALTH_MODEL_VERSION` is computed at read time. |
| Missing vs zero vs unsupported? | Nulls are allowed on t1, t2, frequency, readout, gate_error. Normalizer does not coerce null to 0. IonQ live queue writes 0. Quality string `PARTIAL_MISSING` vs `VALID` vs `CLAMPED_RANGE`. Unsupported metrics are simply absent, not a distinct sentinel. |
| Concurrent ingest | Collector adds rows and commits per discovery cycle. No idempotency key on telemetry primary key (autoincrement). Duplicate polls duplicate points. |
| Backend id collision | String primary key. Provider prefix differs (`ionq_`, `rigetti_`, IBM name as returned). |
| Historical comparability | Changing `* 1e6` or the 0.01 µs floor would make old and new rows look continuous with no version flag. |
| Tenant isolation | QPU telemetry tables have no tenant_id. Governance tables do. |

## Local consistency (2026-12-04 read)

- 4 backends, 4 providers, all `active`.
- Rigetti qubit_count 107 with status ONLINE and an older status sentence. Current ISA validator would return UNKNOWN for a Cepheus-named ISA missing a node. **Stored row and current function disagree.**
- Simulated backends share mock gate lengths 35 and 220.
- Calibration snapshot ages for simulated backends are a few hours relative to timestamps in November 2026 strings stored in the file. This investigation did not treat those clocks as live operations on 2026-12-04.
- File stores beside the DB (names only): `collector_health.json`, `discovery_status.json`, `ingestion_quality.jsonl`, `audit_events.jsonl`, `provider_credentials.json` (not opened), session and preference JSON. Do not publish credential files.

## Retention

Admin routes `GET/POST /admin/retention` exist. Policy text was not executed. No evidence in the schema that old qubit rows are versioned when formulas change.
