# 07 — Formulas and scoring

All expressions are the code, not a claim that the model is the correct physical description. File: `app/analytics/health_vector.py` unless noted. Model version string: `2.0.0-advisory`.

## F_limit

```
F_limit = clamp01( 1 - ( t_gate/(3*T1) + t_gate/(3*T2) ) )
```

Inputs in microseconds. Any non-positive or missing input returns None. Default `t_gate = 0.05` (comment: 50 ns Cepheus 1Q). Builder (`health_vector_builder.py`) prefers mean stored `gate_duration_ns / 1000` and uses `max(mean_1q, mean_2q)` when both exist, else `T_GATE_CZ_US` 0.06 or `T_GATE_1Q_US` 0.05.

### Worked example (in-module self-check)

Inputs: T1 = 200 µs, T2 = 150 µs, t_gate = 0.05 µs.

```
t_gate/(3*T1) = 0.05/600 = 8.3333e-5
t_gate/(3*T2) = 0.05/450 = 1.1111e-4
F_limit = 1 - 1.9444e-4 = 0.999805556
```

`health_vector.py` asserts `abs(fl - 0.999805555) < 1e-8`. Same identity is tested with t_gate 0.06 µs in `tests/test_bengaluru_rigetti_spec.py` (`test_tc29_flimit_hand_check_cz_gate_60ns`).

This uses one gate duration for both T1 and T2 channels and a factor 1/3. The repository does not cite a paper next to the function. Treat as an internal model.

## eta_cal

```
eta = (1 - F_gate) / (1 - F_limit)
```

`F_gate` in `evaluate_qubit` is `1 - gate_error_1q` (single-qubit only). Denominator ≤ 1e-15: return 0 if `F_gate >= F_limit` else 100. Result capped at `ETA_CAP = 100`. Missing inputs → None.

## delta_cal

Sum of absolute z-like terms for T1 and optional gate fidelity. `evaluate_qubit` passes only the T1 leg. Needs baseline and sigma. History shorter than 3 samples → insufficient history (`MIN_T1_SAMPLES_FOR_DELTA`). Confidence text says this is not a validated scientific calibration (`assess_confidence`).

## C_exec

```
C = clamp01( F1q^n1q * F2q^n2q * (1-p_read)^n_meas * exp(-depth * t_gate / T1) )
```

Default circuit `n1q=10, n2q=5, n_meas=10, depth=20`. Readout is clamped to [0, 1]. Missing any factor → None. `F2q = 1 - gate_error_2q` when error is present.

## Router

Order in `route()`:

1. T1 missing → UNKNOWN / HOLD (not GREEN).
2. T1 < t1_crit → RED / ADVISORY_QUARANTINE.
3. Environment severity CRITICAL → RED.
4. eta > 1.5 → YELLOW / RECALIBRATE.
5. delta > 2 → YELLOW.
6. C_exec ≥ 0.5 and eta ≤ 1.2 and eta present and (delta missing or delta ≤ 2) → GREEN / ALLOW.
7. eta or C missing → UNKNOWN / HOLD.
8. Else YELLOW / THROTTLE.

Backend state is worst qubit: any RED → RED; else any YELLOW → YELLOW; else all GREEN → GREEN; GREEN mixed with UNKNOWN → YELLOW (`health_vector_builder.py`).

Legacy card score map: GREEN 100, YELLOW 70, RED 40, UNKNOWN 0. Not a probability.

## Compare ranking

`backend_comparison.py` allows ranking only when modalities match. Deltas are differences of qubit medians. Frontend `pickRoutingRecommendation` sorts by router rank, then lower pending jobs, then higher F_limit. It does not check circuit connectivity.

## Placement ESP

`app/services/placement_advisor.py`:

```
base = (1-e1q)^n1q * (1-e2q)^n2q * (1-e_ro)
shot_factor = min(1, sqrt(shots)/sqrt(1024))
ESP = clamp01( base * (0.85 + 0.15 * shot_factor) )
```

If errors are missing, defaults are e1q=0.01, e2q=0.02, e_ro=0.02. Those defaults can create a score without measurements. QAOA/VQE caution if e2q > 0.03. No dedicated test file found.

## Drift

`drift_analyzer.py`: step percent vs previous point; expanding-window population standard deviation. CRITICAL if |pct| > 30 or |z| > 2.5. DRIFTING if |pct| > 15 or |z| > 1.8. Fewer than 2 points → NORMAL and zero change. Not EWMA.

## Anomaly

See `12_STATISTICAL_METHODS.md`.

## Aggregation

`coherence_aggregate.py` mean/min/max T1/T2. Scan cap 5000 rows. If qubit count is 0, code uses 128 as a query sizing default. That 128 is not a reported device size.
