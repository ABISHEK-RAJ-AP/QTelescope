# Audit closure — stubs, trust, and partial DI fixes

> **For agentic workers:** Implement phase-by-phase; run pytest slices listed per phase before claiming done.

**Goal:** Close operator-trust gaps (demo/provenance, alert scope, metric labels, open DI rows) without inventing vendor collectors or NOT_BUILT scope (hysteresis, peer mesh, ML).

**Architecture:** Honest labels + production env defaults + API/UI scope alignment; stubs stay stubs but documented; NOT_BUILT stays NOT_BUILT unless spec added.

**Tech Stack:** FastAPI, React, existing audit registers in `docs/audit/`.

**Spec:** Prior audit synthesis + `DATA_INTEGRITY_ISSUES.md`, `API_AND_DATA_CONSISTENCY_AUDIT.md`, `GET /health/modules`.

## Global Constraints

- Smallest diff; no new npm deps.
- Do not mark stub vendors "LIVE".
- `DESIGN.md` wins over skill palette guesses for ops UI.
- Commit only when user asks (batch at phase end if asked).

## Review Focus

- Production profile accidentally enables mock fleet.
- Alert counts that disagree across nav/summary/table.
- Queue depth vs job QUEUED conflation.
- Hidden simulated lineage on fleet pages.

---

## Phase 0 — Registers & production defaults (P0 deploy) ✅

| Task | Deliverable | Verify |
|------|-------------|--------|
| 0.1 | `docs/audit/STUB_INVENTORY.md` — stubs, simulated paths, NOT_BUILT | Doc review |
| 0.2 | `DATA_INTEGRITY_ISSUES.md` — link plan, refresh status column | Doc review |
| 0.3 | `ENABLE_MOCK_DATA` default **false** when `QRE_PROFILE=production` | `tests/test_env_profile_mock.py` |
| 0.4 | `.env.production.example` documents mock off | grep |

## Phase 1 — Provenance & fleet trust (P0 DI-08) ✅

| Task | Deliverable | Verify |
|------|-------------|--------|
| 1.1 | Fleet inventory + overview show `DataSourceBadge` when lineage is simulated/mock_catalog (opt-out: hide only on marketing) | manual / component test |
| 1.2 | Platform health tile copy: demo mode explicit | snapshot |
| 1.3 | PARAM classical panel: banner “simulated host metrics” in UI if API says so | `infra` route + page |

## Phase 2 — Alerts & counts (P0 DI-04, PRD-005) ✅

| Task | Deliverable | Verify |
|------|-------------|--------|
| 2.1 | `GET /alerts/summary` includes `list_scope: { limit, offset, total }` | pytest |
| 2.2 | Alerts UI: scope banner uses summary + “load older” uses offset | vitest/e2e smoke |
| 2.3 | Matrix help text: counts from loaded slice vs fleet total | copy |

## Phase 3 — Metric honesty (P0 PRD-006, DI-06) ✅

| Task | Deliverable | Verify |
|------|-------------|--------|
| 3.1 | Shared helper `queueTelemetryLabel` — “pending (telemetry)” vs jobs QUEUED | grep pages |
| 3.2 | Dashboard KPI uses `fleetSummary` fields only with scope string | `DashboardHome` |
| 3.3 | Calibration card: dual badge telemetry age + cal age when stale | `CalibrationStatus.jsx` + API |

## Phase 4 — Security & RBAC (P0 PRD-007) ✅

| Task | Deliverable | Verify |
|------|-------------|--------|
| 4.1 | `tests/test_rbac_exports.py` deny Viewer on report export + admin mutate | pytest |
| 4.2 | Document ENFORCE_RBAC=true in production checklist | audit doc |

## Phase 5 — NOT_BUILT (document only, no fake LIVE)

| Item | Action |
|------|--------|
| Router hysteresis | Keep NOT_BUILT; optional design note in STUB_INVENTORY |
| Braket/Azure/Google | Keep STUB; no adapter unless new epic |
| Federated mesh | Keep snapshot-only |
| ML anomalies | Keep EWMA v1 |
| Govern offerings/facilities routes | QRP matrix; implement only if QRP epic |

## Phase 6 — Verification pass (BV-lite) ✅

| Task | Deliverable | Status |
|------|-------------|--------|
| 6.1 | `pytest tests/test_alert* tests/test_env* tests/test_provenance* -q` | Run 2026-12-02 |
| 6.2 | `cd frontend && npm run test -- --run` (displayLabels, queueMetricCopy, alertsListScope) | Run 2026-12-02 |
| 6.3 | Update `docs/audit/ANALYZE_EXECUTE_VERIFICATION.md` | Wave 2026-12-02 section |

## Deferred (separate epics)

- Full route crawl / a11y matrix (blacklist NOT VERIFIED)
- Timestamp format unification (DI-12)
- Replay state machine (PRD-109)
- Server-side alert filtering beyond pagination