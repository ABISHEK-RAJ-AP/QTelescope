# 00 — Executive summary

Investigation date: 2026-12-04. Mode: read-only. No application code, thresholds, or provider resources were changed. No paid quantum jobs were submitted. No credentials are reproduced.

## What the application is

Q-TeleScope is a FastAPI + React operations console that inventories quantum backends, stores calibration-shaped telemetry, scores qubits with a four-component health vector, raises threshold alerts, and renders fleet, compare, queue, job, and report views.

Local SQLite `data/qtelescope.db` (read-only, about 453 MB, 37 tables) currently holds **four backends**:

| backend_id | provider | telemetry_source | qubit rows | T1 range (stored µs) |
| --- | --- | --- | --- | --- |
| ibm_brisbane | ibm_quantum | simulated:ibm_quantum | 635 / 127 qubits | 36.0 – 253.8 |
| ionq_forte | ionq_quantum | simulated:ionq_quantum | 180 / 36 | 9.23e6 – 1.08e7 |
| cdac_qsim_param | cdac_quantum | simulated:cdac_quantum | 320 / 64 | 276 – 323 |
| rigetti_cepheus_1_108q | rigetti_quantum | live:rigetti_quantum | 535 / 107 | 0.49 – 74.54 |

IBM, IonQ, and C-DAC numbers in this database are simulated. Rigetti rows are labeled live ISA ingest. Raw provider HTTP bodies are not stored, so those Rigetti numbers cannot be re-derived from the database alone.

## What is genuinely integrated

Catalog (`app/providers/catalog.py`) lists 18 providers. **Four have collector code**: IBM Quantum Platform, Rigetti QCS public ISA, IonQ Cloud, C-DAC on-prem REST. The other 14 are credential stubs (`NeutralStubProviderAdapter` returns no backends).

Live collection gaps that the capability registry overstates:

- IBM `get_jobs` returns an empty list.
- Rigetti queue fields are `None`; `get_jobs` is always empty; `parse_isa_properties` does not set `calibration_timestamp`.
- IonQ live path lists backends only. Properties qubits are empty unless mock data is on. Live status sets `pending_jobs` to 0.
- C-DAC live properties are empty unless the configured URL returns them. Stored token is not sent as a bearer.

## Scientific assumptions embedded in code

These are implementation choices, not facts established against vendor manuals in this pass.

1. Stored T1 and T2 are microseconds. Rigetti ISA values are multiplied by 1e6 (`rigetti_adapter.py`). IBM property floats are stored unchanged and then clamped as microseconds (`ibm_adapter.py`, `metric_bounds.py`).
2. Gate error is `1 - fidelity` when a fidelity is supplied (`telemetry_normalizer.py`).
3. Rigetti readout error is `1 - fRO`.
4. Health model `F_limit = 1 - (t_gate/(3 T1) + t_gate/(3 T2))` with default `t_gate` 0.05 µs (comment: Cepheus 50 ns), not a per-architecture measured gate time unless gate durations exist.
5. Router floors differ by modality (superconducting T1 critical 40 µs, trapped ion 500000 µs, neutral atom 50000 µs, simulator 5 µs). Comments call the superconducting pair an alignment with seeded rules, not a device specification.
6. `T2 > 2 T1` raises flag `T2_EXCEEDS_2T1`. It does not delete the sample (`physics_sanity.py`).
7. Unknown modality falls back to superconducting floors. Alias `on_prem` maps to superconducting unless `backend_type` is simulator.
8. Anomaly method is EWMA (alpha 0.25) plus a change-point score. Flags are statistical, not confirmed hardware faults.
9. Every qubit row in the local database has `source_timestamp` equal to ingest `timestamp` (1670/1670). Calibration age lives on a separate snapshot. A dashboard refresh can look like a new measurement time.

## What must be fact-checked before any fix

- IBM Runtime properties units for T1, T2, frequency, anharmonicity, readout_length, gate_length on the cloud REST shape this adapter parses.
- Whether Rigetti benchmark `value` is always seconds for every characteristic named T1 or T2 (minimum stored T1 0.49 µs needs a raw ISA row).
- Whether `fRB` and `fRO` are process fidelities that may be inverted to error by `1 - f`.
- Cepheus 50 ns / 60 ns gate constants used as the default `t_gate` for non-Rigetti qubits.
- Ion characterization API (not implemented) versus mock Forte metrics shown as hardware.
- All numeric alert thresholds in `rule_defaults.py` and `modality_thresholds.py` (no citations in code).

## Tests run

`pytest` on health vector, physics sanity, metric bounds, Bengaluru Rigetti spec, anomaly detector, drift analyzer, backend comparison, rule defaults: **46 passed**. These check the implementation against itself and fixtures. They do not validate vendor physics.

## Readiness

**PARTIALLY_READY_WITH_DOCUMENTED_GAPS.** Code, formulas, thresholds, and one local database are evidenced. Authoritative provider payloads and a browser pass are not.
