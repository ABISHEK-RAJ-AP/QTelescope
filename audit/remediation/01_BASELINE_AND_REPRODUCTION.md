# Baseline

Working tree already contained the discovery dossier. No application commit was created in this pass.

Reproduced in current source before the edits:

- IBM properties copied numeric values and dropped `unit` and per-property `date`. Missing `last_update_date` became `utcnow()`.
- `clamp_gate_duration_ns` multiplied values in `(0, 1)` by 1000.
- Qubit and gate `source_timestamp` fell back to ingest time.
- IonQ status set `pending_jobs` to 0 when the backend was found and when it was missing.
- IBM status used `pending_jobs` default 0. Scoped SSE did the same.
- `PROVIDER_METRICS` listed IonQ and C-DAC metrics the live adapters do not return, and listed Rigetti queue, jobs, calibration time, and gate duration.
- A complete Rigetti ISA was marked ONLINE. A Cepheus graph was expected to have 108 nodes.
- `legacy_backend_card` mapped UNKNOWN to health score 0.
- Placement multiplied success by a shot factor and filled missing errors with 0.01, 0.02, and 0.02.
- Health used 50 ns or 60 ns when gate durations were absent.
- Compare chart capped infidelity at 0.0025.
- Fleet green percent skipped `backend_type=simulator` and still counted `simulated:` hardware rows.

Regression file: `tests/test_scientific_contracts.py`. Targeted pytest: 80 passed.
