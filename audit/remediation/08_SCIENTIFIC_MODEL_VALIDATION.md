# Models

`fidelity_limit` is unchanged: `1 - t/(3 T1) - t/(3 T2)`. It is labeled advisory.

`idle_markovian_average_fidelity` is `(3 + exp(-t/T1) + 2 exp(-t/T2)) / 6`. The router does not call it. For T1 200 µs, T2 150 µs, t 0.05 µs the two infidelities differ (about 0.019444% versus about 0.015275%).

`c_exec` still multiplies gate fidelities by an extra T1 decay. The docstring states that this double-counts decoherence when the fidelities already include it. It is not described as a measured success probability.

Placement no longer changes with shot count and no longer inserts default error rates.

Missing measured gate duration is None. The 50 ns and 60 ns constants remain only as `t_gate_scenario_us`.

Frequency deviation from the fleet median is labeled cross-qubit deviation. The stored field name `frequency_drift_mhz` is unchanged so existing rules still bind. It is not temporal drift.

The 40 µs and 30 µs superconducting floors were not replaced with Rigetti's published medians. The stored 0.49 µs T1 row was not modified.
