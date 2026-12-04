# 21 — Independent discovery review

Reviewer stance: the first write-up is a hypothesis. This pass re-opened the files and the database that would falsify it.

## Re-checked in source (not via the survey notes)

| Claim | Evidence | Result |
| --- | --- | --- |
| IBM T1/T2 stored with no `* 1e6` | `ibm_adapter.py` properties loop assigns `_opt_float` of `T1` and `T2` | Holds |
| Rigetti `* 1e6` | `rigetti_adapter.py` FreeInversionRecovery / FreeInductionDecay branches | Holds |
| Normalizer treats those floats as microseconds and floors at 0.01 | `clamp_positive_time_us` | Holds |
| `source_timestamp` defaults to collection time | `telemetry_normalizer.py` `or coll_time`; collector does not pass calibration time | Holds |
| All DB qubit rows have equal timestamps | SQL `SUM(source_timestamp = timestamp)` equals `COUNT(*)` for all four backends (1670) | Holds |
| T2 > 2 T1 is a flag | `physics_sanity.py` appends `T2_EXCEEDS_2T1` and returns | Holds. Comment mentions clamp; function does not clamp |
| Ion and superconducting floors differ | `modality_thresholds.py` 40 vs 500000; `on_prem` alias to superconducting | Holds |
| F_limit self-check number | formula with 200, 150, 0.05 → 0.999805556 | Holds |
| Jobs empty in live adapters | IBM, Rigetti, IonQ return `[]` on the live path (survey plus Rigetti `get_jobs` comment) | Holds for code. DB job rows exist only on simulated backends |
| Capabilities overclaim | `capabilities.py` includes `t1_us` and `job_status` for `ionq_quantum` while live properties are empty | Holds |
| Rigetti properties omit calibration timestamp | `parse_isa_properties` return dict has identifier, qubits, gates, source | Holds. DB still has Rigetti snapshot rows, so history ≠ current writer |
| README is IBM-only | `README.md` architecture section | Holds and contradicts `registry.py` |

## Re-checked in the database

Simulated vs live split matches `telemetry_source`. Mock gate durations 35 and 220 appear on IBM, IonQ, and C-DAC, not as a spread of device pulse lengths. Rigetti `rx` errors are null. Rigetti status message is not the string current `operational_status_for_isa` returns. That is a real contradiction between stored state and current code, not a documentation nit.

## What the first pass over-weighted

- Route lists are decorator counts, not a schema audit. Left as partial.
- “18 providers supported” would be false. Catalog size is 18; collectors are 4; stubs discover nothing. The dossier says that. Keep it that way.
- Local Rigetti T1 range must not be quoted as a published Cepheus spec.

## Secrets

Aggregates and code references only. `provider_credentials.json` and `api_sessions.json` were not read.

## Verdict

**PARTIALLY_READY_WITH_DOCUMENTED_GAPS**

Ready for an external scientific reviewer to start from these files. Not ready to treat the dossier as a vendor-certified description. Blockers: no sanitized live HTTP bodies, no browser confirmation of labels, IBM unit question open, alert-rule table not exported, full test suite not run.
