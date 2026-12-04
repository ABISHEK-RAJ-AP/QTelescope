# Q-TeleScope master application dossier

Date: 2026-12-04. Phase: discovery only. No fixes.

Supporting files in `audit/discovery/`:

| File | Contents |
| --- | --- |
| 00_EXECUTIVE_SUMMARY.md | What the system does and the local data split |
| 01_SYSTEM_ARCHITECTURE.md | Process and data flow |
| 02_PROVIDER_INVENTORY.md | Adapters versus stubs |
| 03_PROVIDER_CAPABILITY_MATRIX.csv | One row per catalog provider |
| 04_BACKEND_METADATA_REGISTRY.csv | Stored backend fields |
| 05_QUANTUM_METRIC_DICTIONARY.csv | Metrics and conversions |
| 06_THRESHOLD_REGISTRY.csv | Numeric rules and how they are classified |
| 07_FORMULA_AND_SCORING_REGISTRY.md | Health vector, router, placement, worked example |
| 08_END_TO_END_DATA_LINEAGE.md | Provider value to pixel |
| 09_DATABASE_SCHEMA_AND_INTEGRITY.md | Tables and the timestamp collapse |
| 10_API_CONTRACT_INVENTORY.md | Route groups (266 handlers) |
| 11_FEATURE_IMPLEMENTATION_MATRIX.csv | Console sections |
| 12_STATISTICAL_METHODS.md | EWMA and drift |
| 13_FRONTEND_VISUALIZATION_INVENTORY.csv | Charts and null display |
| 14_MOCK_AND_FALLBACK_DATA_AUDIT.md | Simulated and defaulted numbers |
| 15_SCIENTIFIC_REFERENCE_INVENTORY.md | Links found; citations not invented |
| 16_TEST_COVERAGE_AND_RESULTS.md | 46 tests passed; what that does not prove |
| 17_IDENTIFIED_CONTRADICTIONS_AND_RISKS.md | Conflicts for the scientific audit |
| 18_UNANSWERED_QUESTIONS.md | Open fact-checks |
| 19_SANITIZED_PROVIDER_EVIDENCE.json | Fixtures and DB aggregates, no secrets |
| 20_DISCOVERY_COVERAGE_REPORT.md | Counts and gaps |
| 21_INDEPENDENT_DISCOVERY_REVIEW.md | Second-pass checks |
| 22_MISSING_ITEMS_AND_CORRECTIONS.md | What the second pass added |
| 23_FINAL_COVERAGE_MATRIX.csv | Recheck status |

Verdict: **PARTIALLY_READY_WITH_DOCUMENTED_GAPS**.

## 1. What the application does

It polls or mocks quantum backends, normalizes a small metric set into SQLite (or another SQL URL), computes an advisory health vector and threshold alerts, and shows them in a React console (overview, backends, compare, telemetry, jobs, queues, resources, platform, alerts, incidents, action queue, timeline, reports, admin). A development studio and governance API exist beside that path and are not the calibration pipeline.

## 2. Providers and architectures actually supported

Collectors: IBM (superconducting label), Rigetti QCS ISA (superconducting, public instruction-set benchmarks), IonQ (trapped-ion label, backend list only when live), C-DAC (HTTP JSON or mock simulator). Fourteen other names are credential stubs. Local DB architectures present: superconducting mock IBM, trapped-ion mock IonQ, simulator C-DAC, superconducting Rigetti ISA.

## 3. Data genuinely collected

From code, when live calls succeed: IBM configuration, status, properties, coupling map. Rigetti ISA nodes, edges, and usable benchmark characteristics. IonQ backend list. C-DAC whatever the URL returns.

From this machine’s database: Rigetti coherence numbers labeled live; everything else in the four-backend fleet labeled simulated.

## 4. Derived, estimated, or simulated

Derived: readout and gate error from fidelity, F_limit, eta_cal, delta_cal, C_exec, router color, legacy 0–100 card, drift labels, EWMA flags, calibration age, frequency drift in MHz. Estimated or defaulted: placement errors, Cepheus gate time when duration is null, IonQ live queue 0, IBM calibration time “now” if the date is missing. Simulated: mock_data jitter, queues, and jobs.

## 5. Scientific assumptions in the implementation

Stored times are microseconds. Frequencies are GHz. Errors are probabilities in [0, 1]. Fidelity and error are complements. One T2 field is Ramsey unless a separate echo metric appears (it does not). F_limit uses a 1/3 dephasing model and one gate duration. T2 above 2 T1 is suspicious but kept. Modality changes which T1 is “critical”. Same-modality compare is allowed; the formula does not otherwise prove the metrics share a protocol. Anomaly flags are not faults.

## 6. Thresholds and formulas without a citation in repo

All of `rule_defaults.py`, modality floors, eta 1.2 and 1.5, delta 2, C_exec 0.5, drift percents, EWMA alpha and z cuts, placement weights, UI 0.03 edge color, dashboard 50% green and 20 pending jobs. The Cepheus 50 ns and 60 ns comments have no URL in the function.

## 7. Contradictions

README versus four adapters. Capability registry versus empty live IonQ properties and empty Rigetti jobs. Stored Rigetti ONLINE/107/status text versus current ISA status function. Physics comment says clamp; code flags. `source_timestamp` name versus ingest clock. Hardware `backend_type` on simulated IBM and IonQ. Coverage stage “exposed” for metrics the adapter never reads.

## 8. Incomplete

Live jobs for all four adapters. Live queues for Rigetti (unknown) and IonQ properties. T2 echo. Logical qubits. Raw payload archive. Formula version on rows. Placement tests. Browser verification.

## 9. Evidence unavailable

Sanitized live HTTP bodies. Official unit tables checked in this session. `alert_rules` contents. Screenshots. Full pytest. Production Postgres if this SQLite file is only a demo.

## 10. Fact-check next

IBM property units. Rigetti 0.49 µs T1 against the raw characteristic. Meaning of fRB and fRO. IonQ characterization endpoint. Published source for 50 ns and 60 ns and for 40 µs. Whether GREEN is explained as a model in the UI.

## 11. Test before any remediation

Add fixtures that fail if IBM numbers are rescaled without a captured unit, if null queue becomes 0, if `source_timestamp` is set to ingest when calibration time exists, and if simulated lineage can be dropped from a health percent without a visible label. Re-run health, physics, bounds, and Rigetti ISA tests. Do not change thresholds until the fact-check in section 10.

## 12. Files to give an independent scientific auditor

Priority: `MASTER_APPLICATION_DOSSIER.md`, `03`, `04`, `05`, `06`, `07`, `08`, `09`, `11`, `12`, `13`, `14`, `19`, `21`. Then `17`, `18`, `22`, `23`.

Worked numeric check (not a device): F_limit(200 µs, 150 µs, 0.05 µs) = 0.999805556.
