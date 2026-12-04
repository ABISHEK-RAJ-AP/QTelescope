# 10 — API contract inventory

Base path `/api/v1` (`settings.API_V1_STR`). App routes outside it: `GET /`, `GET /healthz`, `GET /readyz`.

Decorator count from `rg "@router.(get|post|put|patch|delete)" app/api`: **266** handlers, plus the 3 app routes. This inventory groups them. It is not a field-by-field OpenAPI dump. Production profile disables `/docs`, `/redoc`, and `openapi.json` (`app/main.py`).

Global: `ApiAuthMiddleware`. Route dependencies use `require_operator`, `require_admin`, or permission strings when RBAC is on. Error body shape: `{error: {code, message, request_id}}`.

## Observe and analyze

| Module | Prefix | Methods (counts) | Notes |
| --- | --- | --- | --- |
| backends.py | /backends | 6 GET | list, status-all, detail, status, telemetry, connectivity |
| topology.py | /backends | 1 GET | `/{id}/topology` |
| qubits.py | /backends/{id}/qubits | 3 GET | list, one qubit, history |
| calibration.py | /calibration | 5 GET | list, detail, history, timeline, diff |
| drift.py | /drift | 3 GET | fleet, backend, qubit |
| metrics.py | /metrics | 6 GET | registry, capabilities, coverage, export, field audit |
| device_capabilities.py | /device-capabilities | 4 GET | coverage and per-device sheet |
| anomalies.py | /anomalies | 2 GET | summary, qubit series |
| replay.py | /replay | 2 GET | timeline, frame |
| queues.py | /queues | 6 GET | current, history, analytics |
| jobs.py | /jobs | 6 GET | list, status, failure taxonomy, timing |
| health.py | /health | 12 | GET vector, compare, coherence, explain; POST quarantine/release/router (`require_operator` on mutations) |
| fleet.py | /fleet | 1 GET | summary |
| operations.py | /operations | 4 GET | centre, discovery, platform health, timeline |
| infra.py | /infra | 2 GET | classical metrics |
| advisor.py | /advisor | 1 POST | placement body |
| events.py | /events | 1 GET | SSE stream |
| reports.py | /reports | 5 | preview, batch, export, bundle, import |
| evidence.py | /evidence | 4 | snapshots and download |

Units are not declared in a shared response schema for every float. Clients assume registry units (µs, dimensionless error, ns, jobs, seconds).

## Record and configure

| Module | Prefix | Count | Auth highlight |
| --- | --- | --- | --- |
| alerts.py | /alerts | 6 | ack, resolve, comment permissions |
| incidents.py | /incidents | 8 | update, resolve, comment |
| admin.py | /admin | 37 | credentials, schedules, rules, discovery, demo profile, retention |
| environment.py | /environment | 8 | ingest mutations require operator |
| auth.py | /auth | 15 | login, MFA, register, reset |
| users.py | /users | 21 | self vs admin |
| federated.py | /federated | 8 | import requires admin |
| research.py | /research | 3 | novelty and ask |

## Governance and studio

Included from `app/main.py`. Development router is skipped when monitoring-only mode is on.

| Area | Approx. decorators | Role |
| --- | --- | --- |
| governance capacity | 24 | inventory, pools, dispatch, metering |
| approvals, quotas, reservations, scheduling, offerings, audit | 21 | workload governance |
| development/* | 41 | circuits, compile, preflight, simulate, reports |

These paths do not ingest IBM or Rigetti calibration. Simulation results are local.

## Contract mismatches to test later

- `PROVIDER_METRICS` says IonQ and Rigetti expose T1, queue, jobs, calibration. Live adapters do not. `GET /metrics/capabilities` can disagree with a live poll.
- Frontend compare sort is not an API field. Two clients can rank differently if one uses only `/health/compare`.
- `frequency_drift_mhz` is computed in the alert evaluator, not stored as its own time series.
- IBM wait time has no unit in the adapter. Registry calls it seconds.

Pagination: list endpoints were not all opened. Do not assume consistent cursor pagination.

Cache: operational GETs may be wrapped by `get_or_set_json` with `CACHE_TTL_*`. A cached health vector can outlive a new poll until TTL or `invalidate_operational_cache`.
