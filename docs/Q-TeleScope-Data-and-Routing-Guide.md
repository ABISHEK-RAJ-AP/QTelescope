# Q-TeleScope — data honesty, coverage v2, routing & placement

Companion to [`Q-TeleScope-Backend-Data-Coverage.md`](Q-TeleScope-Backend-Data-Coverage.md). Vendor field names below are **leads to verify** with `scripts/audit_provider_field_mapping.py`, not guaranteed API contracts.

## 1. What you can show but may not yet

### Qubit-wise (often in raw payloads)

| Signal | IBM | Rigetti ISA | IonQ (keyed) | TeleScope today |
|--------|-----|-------------|--------------|-----------------|
| Readout split P(0\|1), P(1\|0) | `prob_meas0_prep1`, `prob_meas1_prep0` | via fRO | SPAM tuple | Stored in `modality_metrics` (IBM); UI uses aggregate `readout_error` |
| Per-edge 2Q error | coupling gates | fCZ / f2q on instructions | avg 2Q | Registry + topology; Rigetti now maps `error_rate` from fCZ |
| 1Q RB / gate fid | gate `error_rate` | fRB benchmarks | device props | Partial on Rigetti via ISA |
| T2 echo, anharmonicity, readout length | backend.properties | uncommon | varies | IBM adapter maps; registry `t2_echo_us` often empty |
| IonQ all-to-all | N/A | N/A | fully connected | Topology page should say **fully connected** when `topology_type=all_to_all` |

### Derived (no new vendor fields)

- **T2 ≤ 2·T1** — `physics_flags` on health vector qubits (`T2_EXCEEDS_2T1`).
- **Error budget** — compare `F_limit` vs measured gate error (existing health math).
- **Weak-link / calibration diff / stability** — medium roadmap (EWMA + snapshots already partially there).

### Job-wise

- **Queue vs run waterfall** — `GET /jobs/analytics/timing` + Execution → Job monitoring chart (queue p50 vs runtime p50 per backend).
- **Failure Pareto** — `failure_reason` by backend/hour (Job monitoring failure categories chart).
- **Rich metadata** — IBM/IonQ with credentials; Rigetti public ISA: **no** queue/job forensics without deeper QCS integration.
- **Job forensics** — needs layout, shots, depth on `job_records` (schema extension, medium).

### Backend-wise

- **Best time to submit** — heatmap from `backend_telemetry` history.
- **Capability card** — max shots, processor family, `modality_extensions`.

## 2. Coverage v2 — four-state ladder

**UI:** Telemetry → **Metrics coverage** shows pipeline KPI strip, field backlog count, and per-metric pipeline stage in the cell drawer. Resources → **Placement advisor** runs `POST /advisor/placement`.

Metrics Coverage API (`GET /api/v1/metrics/coverage`) now adds `pipeline_stage` per metric:

| Stage | Meaning |
|-------|---------|
| `not_exposed_by_vendor` | Provider capability matrix excludes metric |
| `exposed_not_ingested` | Adapter supports metric, nothing stored |
| `ingested_not_displayed` | In DB, no primary UI surface |
| `displayed` | Shown in operator console |

Manifest + backlog: `GET /api/v1/metrics/field-audit`. Live flatten: `scripts/audit_provider_field_mapping.py --csv coverage-audit.csv`.

**Future:** persist `provider_payload_keys(provider, path, mapped_to, first_seen, last_seen)` from scheduler flatten — cheap honesty index.

## 3. Placement advisor (v1)

- **Spec:** [`docs/product/ADVISOR_PLACEMENT_SPEC.md`](product/ADVISOR_PLACEMENT_SPEC.md)
- **API:** `POST /api/v1/advisor/placement`
- Deterministic ESP + health exclusions; **QUARANTINED** honored; no modality league table.

OpenQASM parsing and subgraph search on topology = **v1.1** (medium).

## 4. Differentiators (backlog)

- Data trust score (sanity + frozen-feed detection).
- Fleet regression alerts on median 2Q error (EWMA).
- Ops SLO view (% GREEN, MTTR).
- Calibration passport (hashed evidence snapshots).
- On-prem environment telemetry (C-DAC fridge/vibration vs T1).

## 5. Suggested delivery order

| Size | Items |
|------|--------|
| **Small** | Payload key inventory (`field-audit` + script), readout split UI, queue/run waterfall, failure Pareto, T2≤2T1 flag, **Rigetti fCZ→gate_error** (done in adapter) |
| **Medium** | Calibration diff, best-time-to-submit, per-edge topology colouring, `job_records` schema extension, advisor subgraph + QASM |
| **Large** | Job forensics at scale, canary jobs, advisor feedback loop, on-prem environment ingest |

## 6. Audit prompt (repeatable)

```bash
ENABLE_MOCK_DATA=true python scripts/audit_provider_field_mapping.py --csv /tmp/provider-field-audit.csv
pytest tests/test_rigetti_qcs_isa.py tests/test_physics_sanity.py -q
```

Manual review checklist:

1. Each `app/providers/*_adapter.py` — fields read from vendor response.
2. `app/normalizers/telemetry_normalizer.py` + entities — fields persisted.
3. Frontend explorer / Resource Health — fields **shown**.
4. Table: `provider | raw_path | mapped_to | shown_in_ui` — merge script output with `GET /metrics/field-audit`.

## 7. Open product questions

| Question | Impact |
|----------|--------|
| Advisor for operators vs developers? | Operator UI vs QASM upload |
| IBM token + which backends live? | Coverage gaps on demo VM |
| Lab job submission for canaries? | Measured vs vendor gap |
| Demo date? | Cuts medium/large scope |

---

**Implementation pointers**

| Area | Path |
|------|------|
| Coverage v2 | `app/metrics/coverage.py`, `app/providers/payload_field_manifest.py` |
| Field audit API | `app/api/metrics.py` (`/metrics/field-audit`) |
| Advisor | `app/api/advisor.py`, `app/services/placement_advisor.py` |
| Physics sanity | `app/analytics/physics_sanity.py`, health vector qubit rows |
| Rigetti 2Q ingest | `app/providers/rigetti_adapter.py` (`error_rate` from fCZ) |