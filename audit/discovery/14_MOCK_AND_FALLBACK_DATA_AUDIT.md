# 14 — Mock, synthetic, fallback, and estimated data

Search covered `app/core/mock_data.py`, `app/providers/mock_provider.py`, `app/core/hybrid_demo.py`, adapter fallbacks, and the local database `telemetry_source` column.

## Generators

| Location | What it fabricates | Activation | Can enter DB | Can drive alerts and health | User told? |
| --- | --- | --- | --- | --- | --- |
| `mock_data.py` | ibm_brisbane, rigetti_aspen_m3, ionq_forte, cdac_qsim_param; jittered T1/T2; gate length exactly 35 and 220 ns; random queue; synthetic jobs | `ENABLE_MOCK_DATA` and adapter miss/unauthenticated paths; hybrid demo | Yes. Local DB has three `simulated:` sources | Yes. Same tables and alert engine | `telemetry_source` prefix `simulated:`. UI `DataSourceBadge` kind simulated / mock_catalog. Badge hidden if demo chip suppressed (`DataSourceBadge.jsx`) |
| `MockProviderAdapter` | IBM-scoped mock | IBM unauthenticated and mock on | Yes | Yes | lineage simulated |
| `ProviderScopedMockAdapter` | per provider mock catalog | hybrid discovery | Yes | Yes | same |
| `hybrid_demo.py` | chooses which providers stay live | `HYBRID_DEMO_ENABLED`, `DEMO_LIVE_PROVIDERS` | Yes | Yes | settings demo profile |
| IBM `last_update_date` missing | calibration time = now | any IBM properties body without that field | Yes, snapshot | Freshness and calibration-age alerts | not labeled estimated |
| IonQ live `pending_jobs: 0` | zero queue | authenticated live status | Yes | queue rules see zero, not unknown | not labeled unknown |
| Placement defaults 0.01 / 0.02 / 0.02 | gate and readout errors | advisor request missing errors | not stored as telemetry; affects recommendation | routing text | not labeled assumed |
| `clamp_positive_time_us` floor 0.01 | lifts tiny positive T1 | any positive below floor | stored value changes | can hide a bad parse | data_quality CLAMPED_RANGE only if raw differed after clamp |
| Rigetti stale ISA cache | last good ISA | fetch failure after a success | served as replay lineage | health uses cached benchmarks | `lineage_mode` replay; status text if isa_stale |
| Neutral stub | empty discover, status UNKNOWN | catalog stub ids | no fake qubits | no | message that live adapter is not installed |
| Frontend | no `Math.random` telemetry | n/a | no | display only | n/a |
| `AuthDemoPresets` | demo login password | UI preset | not telemetry | no | demo sign-in |

## Local DB classification

- `simulated:ibm_quantum`, `simulated:ionq_quantum`, `simulated:cdac_quantum` — do not cite these T1 values as hardware.
- `live:rigetti_quantum` — provider-reported ISA benchmarks after scaling, not a shot-level experiment run by this app. Gate error null. Queue unknown. Jobs absent.
- Job status counts are identical across the three simulated backends (5/20/5/5/5). That is a signature of one generator, not three laboratories.

## Randomness

`DEMO_MOCK_RANDOM_SEED` can fix jitter (`mock_data.py`). Unseeded runs will not reproduce. Health scores on simulated fleets are therefore seed-dependent.

## Estimated models presented beside measurements

`F_limit`, `eta_cal`, `C_exec`, legacy 100/70/40/0, and placement ESP are computed. They are not provider fields. The health model version string exists. The UI must keep them distinct from T1. This pass did not screenshot the labels.
