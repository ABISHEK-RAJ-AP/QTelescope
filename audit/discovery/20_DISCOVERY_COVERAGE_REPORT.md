# 20 — Discovery coverage report

Statuses used: VERIFIED_WITH_RUNTIME_EVIDENCE, VERIFIED_FROM_CODE, PARTIALLY_VERIFIED, UNVERIFIED, CONTRADICTORY, NOT_IMPLEMENTED, NOT_APPLICABLE, BLOCKED.

## Counts

| Item | Count | How counted | Unverified remainder |
| --- | --- | --- | --- |
| Catalog providers | 18 | `CATALOG` list, 4 live + 14 stub | Stub vendor APIs not called (intentional) |
| Backends in local DB | 4 | SQL | Other environments unknown |
| Registry metrics | 12 | `METRIC_REGISTRY` | `t2_echo_us` not ingested |
| Extended fields | 6 named in manifest plus modality keys | code | Full JSON key census of every row not done |
| Threshold rows | 48 in `06_THRESHOLD_REGISTRY.csv` | extracted from named modules | Admin-edited `alert_rules` rows not exported; magic numbers inside frontend CSS not all listed |
| Primary formulas | 8 | health vector (4), router, drift, EWMA, placement ESP | Studio estimators not expanded |
| API route decorators | 266 + 3 | ripgrep | Per-route schema and auth matrix incomplete |
| DB tables | 37 in SQLite; entity model described; development model summarized | sqlite_master + ORM | Not every development column re-read line by line |
| Frontend console destinations | about 30 | `consoleRoutes.js` plus App topics | Browser behavior BLOCKED |
| Visualizations | chart pages listed in CSV | source | Screenshots not taken |
| Focused tests | 46 passed | pytest | Full suite not run |

## Methods

- Read `app/main.py`, `registry.py`, `catalog.py`, `health_vector.py`, `physics_sanity.py`, `modality_thresholds.py`, `telemetry_normalizer.py`, IBM properties loop, Rigetti ISA parse and status, collector calibration block, `metric_bounds.py`, capabilities, payload manifest, README opening.
- Parallel code surveys of adapters, formulas, routes, and frontend (then re-checked the scientific hot spots in source).
- Read-only SQL aggregates. Credential files not opened.
- No provider HTTP. No browser. No code changes.

## Coverage is not 100%

Deliberate gaps: governance and studio business rules beyond “separate from calibration”; every alert rule row in the DB; every chart axis domain; MQTT topic list; OpenAPI field schemas; graphify graph as a source (graph exists at `graphify-out/` and was not queried; conclusions cite source files).

## Second pass

See `21_INDEPENDENT_DISCOVERY_REVIEW.md`. Verdict: **PARTIALLY_READY_WITH_DOCUMENTED_GAPS**.
