# 12 — Statistical methods

Implementation file: `app/analytics/anomaly_detector.py`. Fleet scan: `app/services/anomaly_scan.py`.

## EWMA and z

```
ewma[0] = x[0]
ewma[i] = 0.25 * x[i] + 0.75 * ewma[i-1]
```

Sigma at index i is the population standard deviation of `x[0..i]` (divide by n, not n-1), not the std of EWMA residuals. If that sigma is ~0, sigma becomes `abs(x - ewma)` or 1e-6.

```
z = abs(x - ewma) / sigma
z >= 3.5 → ANOMALY
z >= 2.5 → WARNING
```

Change-point: series length at least 8, segment at least 4, score `|mean2-mean1| / pooled_sqrt` ≥ 2.0.

Fewer than 2 points → `INSUFFICIENT_DATA`.

Scan limits: 80 points, 32 backends, 16 qubits each, metrics `t1`, `t2`, `readout_error` only. Caps 50 hits and 8 watch rows. Method label string: `EWMA + change-point`.

## What this is not

- Not a Shewhart chart with a fixed baseline from a calibration campaign.
- Not a statement that the device faulted. The code emits anomaly flags. Incident creation is a separate service and was not shown to require a hardware root cause.
- Irregular sample intervals are ignored. Each stored row is one point, including duplicate polls of the same calibration.
- Missing points are omitted rather than imputed; a gap does not widen sigma by time.
- Multiple metrics are tested separately. No Bonferroni or false-discovery adjustment appears in this file.
- After a real recalibration, the EWMA is not reset from a marker. A new point just continues the series.
- Constant series: sigma ~ 0, then the fallback sigma equals the residual, so z collapses toward 1 or 0 and should not alarm. The 1e-6 floor can still produce a large z if a single jump happens on a flat series. That edge was not executed here.

## Drift analyzer (separate)

Expanding mean and population std, plus percent step. Thresholds 30% / 2.5σ critical and 15% / 1.8σ warning. Independent of EWMA. Same series can be “drift critical” and “EWMA normal”.

## Tests

`tests/test_anomaly_detector.py` and `tests/test_drift_analyzer.py` passed in the 46-test run. They lock the arithmetic. They do not estimate a false-positive rate on hardware.

## Drift vs anomaly vs incident vs failure

| Word | Code meaning |
| --- | --- |
| drift status | threshold on percent or z in `drift_analyzer.py` |
| anomaly flag | EWMA z or change-point |
| alert | rule operator on a metric (`dynamic_eval.py`) |
| incident | record linked to alerts (`incident_service.py`) |
| job FAILED | job status string, often mock |

The UI can show all of these. Nothing in the detector promotes an EWMA hit to a confirmed coherence collapse.
