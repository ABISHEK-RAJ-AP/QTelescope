# 08 — End-to-end data lineage

## Qubit coherence (representative)

1. **Raw.** IBM: JSON `properties.qubits[]` list of `{name, value}`. Names used: `T1`, `T2`, `frequency`, `readout_error`, `prob_meas0_prep1`, `prob_meas1_prep0`, `anharmonicity`, `readout_length`. Rigetti: ISA `benchmarks[].sites[].characteristics[]` with names T1/T2. IonQ/C-DAC live: no qubit metrics unless mock or on-prem JSON.
2. **Parse.** `IBMProviderAdapter.get_backend_properties`, `parse_isa_properties`. Rigetti multiplies by 1e6. IBM does not.
3. **Validate.** `usable_benchmark_value` on Rigetti only. IBM keeps the float.
4. **Normalize.** `TelemetryNormalizer.normalize_qubit_metric`: `clamp_positive_time_us` (floor 0.01), `clamp_probability` on readout. Anharmonicity copied into `modality_metrics.anharmonicity_mhz` with no scale change. Frequency stored as a float. Column comment in `entities.py` says GHz.
5. **Timestamps.** `timestamp` is ingest `utcnow`. `source_timestamp` is `qubit_raw.source_timestamp` or the same ingest time. Adapters reviewed do not set per-qubit `source_timestamp`. Collector does not copy `calibration_timestamp` onto the qubit row (`telemetry_collector.py` calls normalize without adding it).
6. **Runtime check.** All 1670 `qubit_telemetry` rows have `source_timestamp = timestamp`. Provenance of the measurement instant is not recoverable from that column.
7. **Calibration snapshot.** Written only when properties include `calibration_timestamp`. IBM uses `last_update_date` or **now**. Rigetti properties omit the field, so current code does not write a new snapshot. Older rows exist in the local DB (including Rigetti ages of 0.0). Freshness buckets: ≤6 h Fresh, ≤12 Recent, ≤24 Aging, else Stale (`monitoring/freshness.py`). A second rule can mark Fresh as Aging/Stale from **ingest** age of qubit rows (3 h / 12 h), which moves with every poll.
8. **API.** `app/api/qubits.py` returns stored floats. Health API recomputes the vector from stored telemetry.
9. **UI.** `fmtUs` / `fmtDur`: ≥1e6 µs shown as seconds, ≥1e3 as ms, else µs. Ion chart series divides by 1e6 and labels seconds. Readout rendered times 100 as percent. Nulls become em dash or “Not available”, not a numeric zero (`telemetryPageUtils.js` comment). Compare chart computes `1 - F_limit` with axis cap 0.0025.

## Gates

IBM `gate_error` → `error_rate` → normalizer `gate_error` clamped to [0, 1]. `gate_length` → `clamp_gate_duration_ns`. Values strictly between 0 and 1 are multiplied by 1000 (comment: legacy microseconds stored in an ns column). That heuristic can rescale a real sub-nanosecond number. Rigetti fidelities become `1 - f`. Local live Rigetti `rx` rows have null error and null duration, so the health vector’s measured `t_gate` fallback is the Cepheus constant, not a stored pulse length.

## Queue and jobs

Normalizer: missing `pending_jobs` stays None (not zero). IonQ live status sets 0 explicitly. Mock draws random pending counts (`mock_data.py`). Job tables for IBM, IonQ, and C-DAC in the local DB contain 40 rows each with the same status histogram (20 COMPLETED, 5 RUNNING, 5 QUEUED, 5 FAILED, 5 CANCELLED). Rigetti has no job rows. That pattern matches synthetic jobs, and live adapters return `[]`.

## Health and alerts

Stored T1/T2 feed `evaluate_qubit` and `dynamic_eval`. Alerts store `current_value` and `threshold_value`. They do not store the provider payload or the unit conversion version. `HEALTH_MODEL_VERSION` is attached to the vector response, not to each telemetry row.

## What cannot be reconstructed

- Original provider unit.
- Raw JSON.
- Which IBM calibration publication a simulated row pretends to be.
- For Rigetti, the ISA characteristic `value` before `* 1e6`, because only the scaled float is stored (uncertainty is kept in modality metrics when the parser filled it).

## Double conversion watchlist

| Risk | Where | Status |
| --- | --- | --- |
| IBM seconds interpreted as µs | adapter identity + clamp_positive_time_us | UNVERIFIED against a real properties document |
| Rigetti seconds * 1e6 then UI / 1e6 for ion-style charts | ion chart uses modality, not provider | OK if Rigetti stays superconducting and chart stays in µs |
| Gate ns vs µs | clamp `*1000` if `0<x<1`; device export `/1000` in `mapper.py` | PARTIALLY_VERIFIED — easy to apply twice across export |
| Fidelity shown as error and error as `1-F` again | BackendDetails histograms use health-vector F | VERIFIED_FROM_CODE — one inversion if F was already `1-error` |
| Anharmonicity labeled MHz | normalizer key `anharmonicity_mhz` | UNVERIFIED scale |
| Frequency * 1000 → MHz drift | `dynamic_eval.py` assumes stored frequency is GHz | UNVERIFIED for live IBM |
