# 17 — Contradictions and risks

These are evidence conflicts or behaviors that can mislead an operator. They are **not** numbered defects with a prescribed fix. Severity language follows the requester’s P0–P3 scale as a **hypothesis for the later audit**, not a confirmed production incident.

## P0 candidates (misleading if shown as hardware)

1. **Simulated fleets share the hardware schema.** `ibm_brisbane`, `ionq_forte`, and `cdac_qsim_param` in the local DB are `simulated:*` but `backend_type` for IBM and IonQ is `hardware`. A badge that is hidden (`showDemo` false) would leave hardware-looking cards. Gate lengths 35 and 220 ns are the mock constants.
2. **Identical synthetic job histograms** on those three backends. Execution success rates from this DB are not provider results. Live adapters return no jobs.
3. **Measurement time collapses to ingest time** for all 1670 qubit rows. Any UI that treats `source_timestamp` as the calibration clock will reset age on every poll. Calibration snapshots are a different clock, and Rigetti’s current parser does not fill that clock.

## P1 candidates (units, health, routing)

4. **IBM unit contract is implicit.** Adapter stores T1/T2/frequency/anharmonicity unchanged; registry and column comment assign µs and GHz and the normalizer renames anharmonicity to MHz. Rigetti explicitly converts seconds. If the cloud properties payload uses seconds or hertz, displayed IBM values would be wrong by powers of ten. No captured payload in repo to decide.
5. **Default t_gate 50 ns / 60 ns** is commented as Cepheus and then used whenever measured durations are missing, including other modalities, via `fidelity_limit` default argument and the builder fallback.
6. **Modality floors are undocumented constants** (40 µs, 500 ms-scale ions, neutral atom, simulator 5 µs). `on_prem` aliases to superconducting. A real on-prem device labeled `on_prem` with `backend_type=hardware` inherits the 40 µs rule.
7. **`1 - fidelity` is unconditional** for Rigetti fRO, fCZ, and any `gate_fidelity`. Correct only if those numbers are state fidelities on [0, 1] comparable to IBM `gate_error`.
8. **IonQ live queue 0** and **capabilities matrix overclaim** (T1, jobs, calibration for providers that do not send them). Coverage stage `exposed_not_ingested` blames ingestion for data the adapter never requested.
9. **Router GREEN requires the internal model**, not provider health. Missing eta or C_exec holds at UNKNOWN, which is safer than false GREEN, but a GREEN state is still “model passed”, not “vendor says operational”.
10. **Rigetti ONLINE means the ISA graph is complete**, not that the QPU accepts jobs. Local row says ONLINE with 107 qubits and an **old** status string that current `operational_status_for_isa` does not emit. Stored status and current code disagree.
11. **Placement fills missing errors** with 0.01 and 0.02 and still sorts by ESP.
12. **Compare recommendation** sorts router rank, queue, F_limit. It does not test coupling against a circuit. Frontend infidelity axis is capped at 0.0025, which will clip larger `1 - F_limit`.

## P2 candidates

13. **T2 ≤ 2 T1 is a flag, not a drop.** Good relative to a blind reject. Flag text says “clamp or stale feed” but `coherence_sanity_flags` does not clamp. Comment and behavior differ.
14. **Two drift detectors** (percent/z and EWMA) with different thresholds. Both can be read as hardware drift.
15. **Freshness uses both calibration timestamp and telemetry ingest age**, so polling changes freshness even when the vendor calibration id is unchanged.
16. **IBM missing `last_update_date` becomes now**, which marks calibration Fresh.
17. **Gate duration ×1000 when 0 < x < 1** can rewrite legitimate small numbers.
18. **Schedule categories imply separate polls**; the worker runs one full discovery for all.
19. **README** describes an IBM-only pipeline and “real-time” coherence.
20. **Legacy loginWithToken** does not enable cloud property reads.
21. **C-DAC token is not sent** on the HTTP probe.
22. **Frequency drift rule** multiplies by 1000 assuming GHz stored values. Disabled by default.
23. **Anomaly scan samples 16 qubits**, not the device.
24. **No formula version on historical rows.**

## P3

25. Topology label `heavy_hex` / `octagonal_ring` is assigned by adapter, not inferred from a graph invariant (heavy-hex requires a coupling map to exist, which is weaker than proving the lattice).
26. Logical qubits, max shots, and device location are not stored.
27. `t2_echo_us` is in the registry and manifest and not in the IBM parser.

## Not claimed

This pass did **not** prove that IBM production responses are in seconds. It did **not** prove the 0.49 µs Rigetti T1 is a unit bug. Both are open fact-checks.
