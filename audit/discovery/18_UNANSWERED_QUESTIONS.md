# 18 — Unanswered questions

Each item blocked a stronger claim. Do not fill these from memory during remediation.

1. What unit does IBM Quantum cloud `GET /backends/{name}/properties` use for `T1`, `T2`, `frequency`, `anharmonicity`, `readout_length`, and `gate_length` in the JSON shape this adapter parses (list of `{name, value}`)? Need a sanitized capture.
2. Does that payload include `T2` Ramsey and echo as separate names? The adapter reads only `T2`.
3. Are Rigetti ISA characteristic values for `T1` and `T2` always seconds, including the qubit that stored as 0.49 µs after `* 1e6`?
4. Are `fRB`, `fRO`, and `fCZ` fidelities (so `1-f` is an error probability) or already error rates?
5. Where is the Cepheus 50 ns and 60 ns figure published? The code comment is the only source found.
6. What do IonQ `/v0.3/backends` objects contain for calibration, and which later endpoint has per-qubit T1? Not called by the adapter.
7. Does the local Rigetti row with 107 nodes and status ONLINE come from an ISA whose `name` does not start with `Cepheus` (so expected count is unset) or from code that has since changed? `modality_extensions` stored no `missing_node_ids`.
8. Which `alert_rules` rows in the database override the defaults? Not exported (could contain operator policy; left unread beyond schema).
9. Is Redis cache enabled in this environment, and can a health response be older than `qubit_telemetry.timestamp`?
10. What does the UI show for `telemetry_source=simulated` on Overview when the demo badge is off? Browser not run.
11. Are development-studio simulation results ever merged into `job_records`? No write path was found; not proven absent in every service.
12. Facility MQTT: which sensors exist and are any shown on the quantum health vector? `env_severity_for` can force RED if a facility row is CRITICAL. Sensor list not inventoried.
13. Full pytest result and CI status. Only eight modules were run.
14. Whether historical calibration snapshots for Rigetti (age 0.0) were written by removed code that stamped `now`. Current `parse_isa_properties` cannot write them.
