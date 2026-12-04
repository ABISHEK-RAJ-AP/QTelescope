# 16 — Tests and reproducibility

## Command

```
python3 -m pytest tests/test_health_vector.py tests/test_physics_sanity.py \
  tests/test_metric_bounds.py tests/test_bengaluru_rigetti_spec.py \
  tests/test_anomaly_detector.py tests/test_drift_analyzer.py \
  tests/test_backend_comparison.py tests/test_rule_defaults.py -q --tb=no
```

Result: **46 passed**, 3 warnings (Pydantic class config, Starlette httpx), about 5 s. Date 2026-12-04.

## What passed means

| Test module | Locks |
| --- | --- |
| test_health_vector.py | F_limit arithmetic, eta cap, missing T1 is UNKNOWN, T1 below crit is RED |
| test_physics_sanity.py | T2 > 2 T1 flag |
| test_metric_bounds.py | probability clamp, time floor, legacy duration ×1000 |
| test_bengaluru_rigetti_spec.py | ISA node counts, no invented edges, T1 seconds→µs on a **constructed** ISA, dead fRB dropped, F_limit hand check |
| test_anomaly_detector.py | EWMA z labels |
| test_drift_analyzer.py | percent and z labels |
| test_backend_comparison.py | same-modality ranking gate |
| test_rule_defaults.py | ion T1 floor is not the 40 µs superconducting number |

## Not run

Full `pytest` suite, browser flows, live IBM/IonQ/Rigetti HTTP, database migration tests, placement advisor (no dedicated test found), visualization pixel tests.

## Not the same as scientific validation

A passing test shows the function matches the author’s expected number. `test_tc09` builds a dict with `value: 3.2e-5`. It does not download Cepheus ISA. The 40 µs threshold tests assert the constant, not that 40 µs is a healthy transmon boundary.

## Critical paths with thin or missing tests

- Placement ESP and default error fill-in.
- IBM properties unit contract against a sanitized fixture (no such fixture found; `tests/fixtures` is used for empty Rigetti ISA JSON).
- `source_timestamp` copied from calibration time (behavior is the opposite, and no test was found that requires them to differ).
- IonQ characterization parsing (unimplemented).
- End-to-end UI unit labels.

## Reproducing the database snapshot

The local file is an environment artifact, not a fixture committed as the source of truth for this report. Aggregates are in `19_SANITIZED_PROVIDER_EVIDENCE.json`. Re-query with `sqlite3` URI `mode=ro` if the file is still present. Do not copy `provider_credentials.json` or session files into the audit bundle.
