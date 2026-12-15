# Full change summary — discovery, remediation, and code fixes

**Date:** 2026-12-04  
**Git:** commit `64815e4` on `main` (scientific telemetry remediation)  
**Release verdict:** **NOT_READY** — see `23_RELEASE_READINESS_REPORT.md`

This document lists **what was audited**, **what was created**, **each finding by priority**, **the fix**, and **what remains open**.

---

## 1. What happened (two phases)

| Phase | Folder | Purpose |
| --- | --- | --- |
| **Discovery** (read-only) | `audit/discovery/` | Map architecture, providers, metrics, formulas, DB, API, frontend, risks — no code changes |
| **Remediation** (fixes + evidence) | `audit/remediation/` | Reproduce issues, fix P0/P1 contracts, document limits, ledger R1–R26 |

Discovery concluded **PARTIALLY_READY_WITH_DOCUMENTED_GAPS**. Remediation shipped code + tests; hostile `audit/final/` and live payload replay were **not** done in this pass.

---

## 2. Audit artifacts created (committed)

### 2.1 `audit/discovery/` (24 items)

| File | Contents |
| --- | --- |
| `00_EXECUTIVE_SUMMARY.md` | Product scope, 4 backends in local DB, integration gaps |
| `01_SYSTEM_ARCHITECTURE.md` | FastAPI/React/collectors flow |
| `02_PROVIDER_INVENTORY.md` | 18 catalog providers; 4 with real collectors |
| `03_PROVIDER_CAPABILITY_MATRIX.csv` | Claimed vs actual capabilities |
| `04_BACKEND_METADATA_REGISTRY.csv` | Per-backend metadata snapshot |
| `05_QUANTUM_METRIC_DICTIONARY.csv` | Metric names and storage |
| `06_THRESHOLD_REGISTRY.csv` | Alert/router thresholds in code |
| `07_FORMULA_AND_SCORING_REGISTRY.md` | Health, F_limit, placement formulas |
| `08_END_TO_END_DATA_LINEAGE.md` | Ingest → DB → API → UI |
| `09_DATABASE_SCHEMA_AND_INTEGRITY.md` | Tables, timestamp integrity finding |
| `10_API_CONTRACT_INVENTORY.md` | Route list and contracts |
| `11_FEATURE_IMPLEMENTATION_MATRIX.csv` | Feature vs implementation |
| `12_STATISTICAL_METHODS.md` | EWMA, drift, anomaly approach |
| `13_FRONTEND_VISUALIZATION_INVENTORY.csv` | Charts/KPIs per page |
| `14_MOCK_AND_FALLBACK_DATA_AUDIT.md` | Mock vs live lineage |
| `15_SCIENTIFIC_REFERENCE_INVENTORY.md` | What code cites vs what is assumed |
| `16_TEST_COVERAGE_AND_RESULTS.md` | Pre-remediation pytest snapshot |
| `17_IDENTIFIED_CONTRADICTIONS_AND_RISKS.md` | Cross-cutting risks |
| `18_UNANSWERED_QUESTIONS.md` | Needs vendor/manual fact-check |
| `19_SANITIZED_PROVIDER_EVIDENCE.json` | Redacted external evidence pointers |
| `20_DISCOVERY_COVERAGE_REPORT.md` | Coverage of discovery scope |
| `21_INDEPENDENT_DISCOVERY_REVIEW.md` | Second-pass review notes |
| `22_MISSING_ITEMS_AND_CORRECTIONS.md` | Gaps and corrections to discovery |
| `23_FINAL_COVERAGE_MATRIX.csv` | Row/column coverage |
| `MASTER_APPLICATION_DOSSIER.md` | Consolidated dossier |

### 2.2 `audit/remediation/` (25 items)

| File | Contents |
| --- | --- |
| `00_MASTER_REMEDIATION_PLAN.md` | Order of work and release gate |
| `01_BASELINE_AND_REPRODUCTION.md` | How issues were reproduced |
| `02_SCIENTIFIC_EVIDENCE_REGISTRY.csv` | Evidence rows for fixes |
| `03_PROVIDER_INTEGRATION_MATRIX.csv` | Post-fix integration truth |
| `04_PROVIDER_API_CONTRACTS.md` | Provider field contracts |
| `05_QUANTUM_METRIC_REGISTRY.csv` | Metric registry after fixes |
| `06_UNIT_CONVERSION_VALIDATION.md` | Unit rules IBM/IonQ/Rigetti |
| `07_THRESHOLD_POLICY_REGISTRY.csv` | Threshold policy (unchanged floors noted) |
| `08_SCIENTIFIC_MODEL_VALIDATION.md` | F_limit, placement advisory labels |
| `09_STATISTICAL_VALIDATION.md` | Anomaly/drift methodology |
| `10_DATA_PROVENANCE_AND_LINEAGE.md` | Timestamps, simulated vs live |
| `11_DATABASE_MIGRATION_REPORT.md` | Alembic + legacy flagging |
| `12_PROVIDER_FORENSIC_FINDINGS.md` | Per-provider findings |
| `13_FEATURE_COVERAGE_MATRIX.csv` | Features after remediation |
| `14_API_COVERAGE_MATRIX.csv` | API coverage |
| `15_FRONTEND_VISUALIZATION_AUDIT.md` | UI fixes scope |
| `16_SECURITY_VALIDATION.md` | Registration/RBAC notes |
| `17_PERFORMANCE_AND_SCALABILITY.md` | Scan caps, scale limits |
| `18_TEST_EXECUTION_REPORT.md` | pytest/vitest runs (447 + 79) |
| `19_BROWSER_EVIDENCE.md` | Browser pass **not** done |
| `20_REMEDIATION_LEDGER.csv` | **R1–R26** canonical ledger |
| `21_UNRESOLVED_BLOCKERS.md` | Still open |
| `22_INDEPENDENT_FINAL_REVIEW.md` | Remediation review |
| `23_RELEASE_READINESS_REPORT.md` | **NOT_READY** verdict |
| `24_FULL_CHANGE_SUMMARY.md` | This file |

### 2.3 Supporting script

- `scripts/audit_provider_field_mapping.py` — provider field mapping helper for audits

---

## 3. Remediation ledger — issue, priority, fix, status

Priority: **P0** = wrong data / trust break; **P1** = misleading science or routing; **P2** = UX/clarity.

| ID | Pri | Issue | Fix | Status |
| --- | --- | --- | --- | --- |
| **R1** | P0 | IBM missing calibration date became “now” | Store **null** when date missing | fixed |
| **R2** | P0 | IBM T1 unit ignored (could mis-scale) | Explicit unit conversion (`us` identity, `s` → µs) | fixed |
| **R3** | P0 | Anharmonicity copied into MHz field | GHz→MHz with sign; missing unit not guessed | fixed |
| **R4** | P0 | Gate duration &lt;1 ns wrongly ×1000 | Removed bogus rescale | fixed |
| **R5** | P0 | `source_timestamp` defaulted to ingest time | **Null** on new rows; legacy copy flagged `LEGACY_TIMESTAMP_UNVERIFIED` | fixed (values not rewritten) |
| **R6** | P0 | Missing IonQ/IBM queue stored as **0** | **Null**; fleet sum null when unknown | fixed |
| **R7** | P0 | Capabilities overstated IonQ/Rigetti/C-DAC | Capability sets match live adapter output only | fixed |
| **R14** | P0 | Simulated hardware in **live fleet %** | `excludedFromLiveFleet` via `data_lineage` | fixed |
| **R22** | P0 | IBM discovery: queue default 0; coupling map → heavy-hex | Queue **null**; topology unknown unless declared | fixed |
| **R24** | P1 | OpenAPI/RBAC tests: no `backends` table | `pytest_configure` applies schema | fixed |
| **R8** | P1 | 107-node Cepheus rejected; ISA marked ONLINE | Keep published 107-node variant; status not fake ONLINE | fixed |
| **R9** | P1 | Missing gate duration filled with 50/60 ns constants | Duration only when measured | fixed |
| **R10** | P1 | Placement rose with shots; invented errors | Removed shot factor; missing errors stay missing | fixed |
| **R11** | P1 | F_limit treated as physical fidelity | Documented advisory; Markovian formula separate, not wired as replacement | fixed |
| **R15** | P1 | Frequency **median** labeled “drift” | `frequency_deviation_mhz` (spatial) vs `frequency_drift_mhz` (temporal history) | fixed |
| **R16** | P1 | IonQ characterization not ingested | v0.3 parser; backend-scoped; seconds→µs/ns | fixed |
| **R17** | P1 | Floors 40/30 µs vs literature medians 25/10 | **Floors unchanged** (policy, not auto-replaced) | **open** |
| **R18** | P1 | EWMA not a calibrated control chart | Sigma from **prior points only**; methodology says heuristic | **partial** |
| **R19** | P1 | Unknown/on-prem used superconducting floors | No coherence floor; router stays UNKNOWN | fixed |
| **R20** | P1 | Simulator had 5 µs coherence floor | No physical floor for simulator | fixed |
| **R25** | P1 | 2Q placement ignored coupling | Exclude disconnected components; all-to-all exception | fixed |
| **R26** | P1 | Frequency history not loaded for drift | Collector attaches history before alerts | fixed |
| **R23** | P1 | Unknown queue sorted as negative depth | Unknown sorts **after** reported depths | fixed |
| **R12** | P2 | UNKNOWN health score shown as 0 | **Null** health score | fixed |
| **R13** | P2 | Compare chart infidelity cap 0.0025 | Cap removed | fixed |
| **R21** | P2 | Trapped-ion recovery used crit+10 µs | Uses profile warning (1e6 µs) | fixed |

---

## 4. Main code areas changed

### 4.1 Providers & units

| Area | Files | What changed |
| --- | --- | --- |
| IBM | `app/providers/ibm_adapter.py`, `ibm_properties.py`, `app/core/unit_convert.py` | Topology honesty, queue null, unit-aware properties, calibration date null |
| IonQ | `app/providers/ionq_adapter.py` | v0.3 characterization, backend-scoped metrics, timing seconds→µs/ns, empty per-qubit when not provided |
| Rigetti | `app/providers/rigetti_adapter.py`, `rigetti_isa_validation.py` | 107-node acceptance, no fake durations, lineage |
| Normalizer | `app/normalizers/telemetry_normalizer.py` | Missing `source_timestamp` → unknown flag path |
| Mock/on-prem | `mock_provider.py`, `onprem_adapter.py`, `sdk/contract.py` | Align honesty contracts |

### 4.2 Alerts, analytics, routing

| Area | Files | What changed |
| --- | --- | --- |
| Frequency | `app/alerts/dynamic_eval.py`, `frequency_history.py`, `telemetry_collector.py` | Spatial vs temporal frequency; history attach |
| Anomaly | `app/analytics/anomaly_detector.py`, `app/services/anomaly_scan.py` | Prior-only sigma; coverage/caps in response |
| Health/router | `health_vector.py`, `modality_thresholds.py`, `coherence_aggregate.py` | UNKNOWN null score; modality floors |
| Placement | `placement_advisor.py`, `device_selection.py`, `topology_eligibility.py` | Coupling-aware 2Q; unknown queue ordering |
| Schema/DB | `app/core/schema.py`, `app/models/entities.py`, Alembic `20261203_0020`, `20261204_0021` | Nullable `pending_jobs`; `backends.is_hidden`; legacy timestamp flag on apply |

### 4.3 API, fleet, evidence

- Fleet visibility: `app/services/fleet_visibility.py`, fleet/evidence/report APIs — hide simulated from live %, hidden backends
- Capabilities/registry: `app/metrics/capabilities.py`, `coverage_export.py` — reduced claims
- Monitoring-only profile: `app/core/monitoring_only.py`
- Federated registry prod defaults: `app/federated/registry.py`

### 4.4 Frontend

| File | Fix |
| --- | --- |
| `frontend/src/pages/fleetData.js`, `DashboardHome.jsx` | Exclude simulated lineage from live fleet % |
| `BackendComparison.jsx` | Remove infidelity yMax 0.0025 |
| `queueWaitDisplay.js`, `QueueMonitoring.jsx` | Unknown queue sorts last |

### 4.5 Tests (new or expanded)

- `tests/test_scientific_contracts.py` — main contract suite
- `tests/test_anomaly_detector.py`, `test_backend_queue_null_api.py`, `test_fleet_visibility.py`, `test_evidence_payload_scope.py`, `test_monitoring_only_api.py`, `test_rigetti_lineage_auth.py`, `test_federation_registry_prod.py`, `test_dead_coupling_edge_alerts.py`, `test_audit_p0_regressions.py`, `test_audit_critical_extract.py`
- `tests/conftest.py` — schema before collection
- `tests/test_public_registration.py` — prod registration 403 test (no invalid `lifespan="off"`)

---

## 5. Database & data honesty (local)

- **Migrations:** `pending_jobs` nullable; `is_hidden` on backends
- **Legacy rows:** Qubit/gate rows where `source_timestamp == timestamp` flagged **`LEGACY_TIMESTAMP_UNVERIFIED`** on schema apply (and manually on local SQLite); **numeric values not rewritten** (e.g. Rigetti T1 0.49 µs unchanged)
- **`data/qtelescope.db`:** gitignored — not in commit

---

## 6. Verification (post-fix)

| Check | Result |
| --- | --- |
| `python3 -m pytest tests -q` | **447 passed** |
| `cd frontend && npx vitest run` | **79 passed** |
| Browser UAT | Not run |
| Live IBM/IonQ/Rigetti HTTP replay | Not run |
| Full `audit/final/` hostile review | Not run (separate session) |

---

## 7. Deliberately still open

- 14 catalog providers remain **stubs**
- Superconducting **40 µs / 30 µs** router floors (R17)
- **F_limit** and **c_exec** remain **advisory**; no full channel simulation
- **Circuit edge mapping** / transpile-level routing (only coupling component size + map presence)
- Anomaly scan **resource caps** (coverage reported, not removed)
- **IBM job listing** still empty
- No **historical DB value migration** for old scaling mistakes
- Release: **NOT_READY** until live payloads, browser, and acceptance review

---

## 8. Quick reference

- Canonical row-level list: `20_REMEDIATION_LEDGER.csv`
- Open items: `21_UNRESOLVED_BLOCKERS.md`
- Test log: `18_TEST_EXECUTION_REPORT.md`
- Discovery entry point: `audit/discovery/00_EXECUTIVE_SUMMARY.md`