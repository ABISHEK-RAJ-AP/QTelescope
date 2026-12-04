# 22 — Missing items and corrections

Corrections applied to the dossier after the second pass. Nothing in application code was changed.

## Added after re-read

1. `source_timestamp == timestamp` on every qubit row (runtime), not only a default in the normalizer.
2. IBM calibration fallback to `utcnow` when `last_update_date` is absent.
3. Anharmonicity stored under the key `anharmonicity_mhz` with no conversion.
4. `on_prem` → superconducting threshold alias.
5. Placement advisor numeric defaults when errors are missing.
6. Frontend compare axis cap `yMax: 0.0025` and client sort that is not the API ranker.
7. Stored Rigetti status sentence vs current `operational_status_for_isa` strings.
8. Stored Rigetti `qubit_count` 107 with `operational_status` ONLINE.
9. Live Rigetti gate rows exist but error and duration are null, so `t_gate` falls back to the Cepheus constants.
10. Identical job histograms on the three simulated backends.
11. `capabilities.py` versus adapter reality, and the coverage ladder calling that `exposed_not_ingested`.
12. README architecture is stale.
13. Physics flag comment says clamp; code only flags.
14. Freshness can change from ingest age of qubit rows even when the vendor calibration id is stable.
15. C-DAC bearer token not attached by the adapter.
16. Legacy IBM token login does not turn on cloud property fetches.
17. `t2_echo_us` registered, not parsed.

## Still missing from the dossier (accepted gaps)

- Full OpenAPI field list for all 266 handlers.
- Every numeric literal in frontend CSS and copy.
- Contents of `alert_rules` (left unread).
- MQTT topic inventory.
- Screenshots.
- A raw Rigetti ISA snippet. Not stored in SQLite, not re-downloaded (would be a network read of a public URL; skipped to avoid mixing a new payload into a database-backed claim without a retention path).
- Development studio estimators and governance policy numbers.
- Graphify query. Graph directory exists; this dossier cites files instead.

## Corrections to tempting wrong conclusions

| Tempting claim | Correction |
| --- | --- |
| IBM T1 is displayed in the wrong unit | Not shown. Code assumes the payload number is already µs. Unverified. |
| T2 > 2 T1 drops data | It sets a flag only. |
| Four live vendors all stream jobs and queues | They do not. |
| 18 integrations are implemented | 14 are credential slots. |
| Rigetti ONLINE means the QPU is healthy and accepting work | Code defines ONLINE as a complete ISA graph. Queue is unknown. |
| Database T1 for Brisbane is an IBM calibration | `telemetry_source` is simulated. |
| Passing tests prove the thresholds | Tests lock the constants. |
