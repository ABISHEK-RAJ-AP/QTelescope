# 01 — System architecture

Status of this document: VERIFIED_FROM_CODE unless a row says otherwise. Runtime notes use the local SQLite file only.

## Stack

- API: FastAPI (`app/main.py`), prefix `/api/v1`, version string in `app/core/config.py` (`PROJECT_NAME`, `VERSION` 1.0.0).
- UI: React under `frontend/src`, routes in `appNav.js` / `App.jsx`, charts via ECharts (`QtECharts.jsx`).
- DB: SQLAlchemy. `DATABASE_URL` default `sqlite:///./data/qtelescope.db`. Non-sqlite URLs use a pool (`app/core/database.py`). Comment in config mentions PostgreSQL; default in code is SQLite.
- Cache: Redis or Valkey if `REDIS_URL` or `VALKEY_URL` and `CACHE_ENABLED` (`app/core/cache.py`). In-process L2. Prefixes invalidated: health, alerts, fleet, operations, backends, reports, queues, calibration.
- Scheduler: `collection_scheduler.py` tick 15 s. A due schedule runs **one** full `HardwareDiscoveryEngine.run_auto_discovery`, then stamps every enabled schedule. Default intervals seeded in `admin.py` (status 120 s, queue 60 s, properties 600 s, calibration 600 s, connectivity 3600 s, jobs 30 s) are labels. They do not select different collectors.
- Also started in lifespan: MQTT subscriber (`app/facility/mqtt_subscriber.py`), simulation runner (`app/workers/simulation_runner.py`).
- Auth: `ApiAuthMiddleware` plus optional RBAC (`ENFORCE_RBAC`). Sessions in `data/api_sessions.json` and related user tables. Secrets not copied here.

## Data flow

```
Provider HTTP or mock generator
        → adapter (ibm / rigetti / ionq / onprem / stub)
        → TelemetryCollector
        → TelemetryNormalizer (clamp, lineage string, source_timestamp default)
        → tables backends, qubits, connectivity_edges,
          backend_telemetry, qubit_telemetry, gate_telemetry,
          calibration_snapshots, job_records
        → analytics (health vector, drift, anomaly, freshness, alerts)
        → FastAPI
        → React formatters and ECharts
```

Bypass paths:

- Mock generators write the same tables with `telemetry_source` prefix `simulated:`.
- Neutral stubs never discover backends.
- Facility environment ingest is a side channel (`/environment`), not qubit calibration.
- Development studio simulation jobs (`simulation_jobs`) are local circuit runs, separate from provider `job_records`.
- Frontend does not recompute `F_limit`, `eta_cal`, or `C_exec`. It does compute display percents, `1 - F`, ion-axis seconds, and a compare sort key.

## README contradiction

`README.md` architecture diagram names only IBM Quantum and a single IBM adapter. Code registers four live adapters and 14 stubs (`app/providers/registry.py`, `catalog.py`). Treat the README as stale.

## Realtime

`GET /api/v1/events/stream` is SSE (`app/api/events.py`). No WebSocket quantum stream was found in the router list. Live telemetry page consumes that stream plus stored samples. Stored samples are poll snapshots, not a continuous instrument trace.

## Deployment flags (names only)

`ENABLE_MOCK_DATA`, `HYBRID_DEMO_ENABLED`, `DEMO_LIVE_PROVIDERS`, `HYBRID_DEMO_WITH_MOCK`, `COLLECTION_SCHEDULER_ENABLED`, `STARTUP_HARDWARE_DISCOVERY`, `MONITORING_ONLY` via `monitoring_only_enabled()`, `IONQ_LIVE_ENABLED`.

Hybrid demo (`app/core/hybrid_demo.py`) can keep Rigetti on the public ISA and serve other providers from `ProviderScopedMockAdapter`.
