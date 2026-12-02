# Stub, simulated, and NOT_BUILT inventory

**Purpose:** Single register for honest gaps (not marketing).  
**Plan:** `docs/superpowers/plans/2026-12-02-audit-closure-phased.md`  
**Updated:** 2026-12-02

## STUB (credential slot, no poll adapter)

| Provider IDs (sample) | Code | UI |
| --- | --- | --- |
| `aws_braket`, `azure_quantum`, `google_quantum`, … (~15) | `app/providers/catalog.py`, `NeutralStubProviderAdapter`, `stub_save()` | Admin integrations “Stub only” |
| Module flag | `GET /health/modules` → `providers_catalog: STUB` | Platform / module strip |

**Behavior:** Credentials persist; `discover_backends()` returns `[]`; no fake vendor telemetry.

## Simulated / demo paths

| Path | Trigger | Lineage label |
| --- | --- | --- |
| Mock fleet seed | `ENABLE_MOCK_DATA` (dev default on; **production profile default off** since Phase 0.3) | `simulated`, `mock_catalog` |
| Hybrid demo | `HYBRID_DEMO_ENABLED`, `DEMO_LIVE_PROVIDERS` | Mixed live + simulated per provider |
| Live adapters in mock mode | IBM/IonQ/on-prem when mock on | Adapter reports `simulated` |
| PARAM classical metrics | `app/infra/classical_metrics.py` | `simulated:param_hpc` |
| Queue samples | Some ingest from `BackendTelemetryModel` not vendor SLA | Comment in `app/api/queues.py` |

**UI:** Fleet inventory + overview show `FleetDataSourceBadge` for demo/simulated (Phase 1.1).

## NOT_BUILT (explicit in API / audit)

| Feature | Evidence |
| --- | --- |
| Router hysteresis / dwell | `app/api/health.py` modules only |
| Live federated peer mesh | `app/api/federated.py` `live_peer_mesh: NOT_BUILT` |
| ML anomaly models | `app/research/novelty_audit.py`; EWMA v1 only |
| Vendor scheduler control | Advisory quarantine only |
| Braket/Azure/Google collectors | STUB catalog entries |
| Slurm/Prometheus classical | Research opportunity R3 |
| External QPU synthetics | `synthetic_probe.py` = DB ping only |
| Facility MQTT (without env) | `app/facility/mqtt_boundary.py` |
| Q-Govern routes: offerings, facilities, institutions, settings | `QRP_PAGE_IMPLEMENTATION_MATRIX.md` |
| Govern SMTP notify | `notifyConfigLabel.js` — log only |

## LIVE (core TeleScope pipeline)

Discover → `TelemetryCollector` → normalize → DB → `AlertEngine` → read APIs (`/health/vector`, `/backends`, `/alerts`, SSE `/events`).  
Live provider adapters: **IBM, Rigetti, IonQ, C-DAC/on-prem** (`adapter: live` in catalog).

## Do not implement without new epic

- Fake LIVE labels for stub vendors  
- Full Braket/Azure drivers in this closure plan  
- Router hysteresis without `HEALTH_MODEL` spec update  