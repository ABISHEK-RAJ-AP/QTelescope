# Data integrity issue register

**Purpose:** P0 launch blockers from product brief + observed screenshots — trace API → DB → UI.  
**Rule:** No item marked **Verified** without cross-page check or test.  
**Closure plan:** `docs/superpowers/plans/2026-12-02-audit-closure-phased.md` · **Stub register:** `STUB_INVENTORY.md`

| ID | Symptom | Severity | Root area | Status | Notes |
| --- | --- | --- | --- | --- | --- |
| DI-01 | Backend count differs (Overview vs registry) | P0 | Registry filter / mock purge / dashboard sources | **Partial** | `refresh_demo_fleet.py` + mock catalog; verify after seed |
| DI-02 | Ghost backend (`rigetti_cepheus_*`) alerts, not in library | P0 | Orphan alerts + discovery | **Partial** | `resolve_orphan_backend_alerts`; `scripts/rigetti_demo_prep.sh`; Admin Rigetti profile |
| DI-03 | Pending jobs 0 / 9 / 2729 across pages | P0 | Metric definition | **Fixed** | Overview uses `fleetSummary.pending_jobs_telemetry`; label "queue telemetry" |
| DI-04 | Alert counts disagree (87 crit / 189 active / 193 loaded) | P0 | Summary vs list vs filters | **Fixed** (slice) | `GET /alerts/summary` `list_scope`; Alerts `ScopeBanner` + Load older offset; vitest `alertsListScope.test.js` |
| DI-05 | Rigetti ONLINE vs BACKEND_OFFLINE incident | P0 | operational_status vs alert engine | **Partial** | Collector updates `operational_status`; offline alert auto-resolve when online |
| DI-06 | Stale telemetry vs "Fresh" calibration | P0 | calibration age vs collect time | **Fixed** (slice) | API `qubit_telemetry_age_hours`; Calibration UI note when cal fresh but telemetry stale; `test_calibration_qubit_telemetry_age.py` |
| DI-07 | Green % inflated by simulators | P0 | Dashboard aggregation | **Fixed** | `isSimulatorBackend` excluded from green-qubit KPI |
| DI-08 | Live vs simulated mixed without badge | P0 | Provenance | **Fixed** (slice) | Fleet badges + Platform health `ScopeBanner` + PARAM simulated banner; compare hides demo wording by design |
| DI-09 | Duplicate ACTIVE alerts (same rule) | P1 | Alert engine | **Fixed** | ACK counts as open; `dedupe_open_alerts` on demo refresh |
| DI-10 | Test rules / users in production UI | P0 | Admin filters | **Partial** | Hide test rules/users + delete test rules action |
| DI-11 | Raw SQL in DLQ admin UI | P0 | Admin copy | **Partial** | `operatorFault` summarization |
| DI-12 | Timestamps mixed formats | P1 | Format layer | **Open** | `formatIST` / relative tooltips — audit exports next |

**Verification commands**

```bash
python3 scripts/seed_demo_fleet.py --force   # ENABLE_MOCK_DATA=true
python3 -m pytest tests/test_alert_dedupe.py -q
```
