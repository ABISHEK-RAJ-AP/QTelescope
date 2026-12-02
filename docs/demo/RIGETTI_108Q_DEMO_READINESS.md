# Rigetti 108Q credible demo runbook

**Use when:** C-DAC / Rigetti proposal — live Q-TeleScope + optional QRP govern app.  
**Honesty spec:** [`docs/Q-TeleScope-Backend-Data-Coverage.md`](../Q-TeleScope-Backend-Data-Coverage.md)

## One-command VM prep

```bash
cd /path/to/Quantum_Monitoring-main
git pull origin main
bash scripts/rigetti_demo_prep.sh
# Restart API after .env change (your usual deploy / uvicorn restart)
```

**UI alternative (Admin → Settings → Platform data mode):** **Apply Rigetti 108Q credible demo** (requires `platform:manage`).

## What the profile sets

| Key | Value |
| --- | --- |
| `ENABLE_MOCK_DATA` | `false` |
| `HYBRID_DEMO_ENABLED` | `true` |
| `DEMO_LIVE_PROVIDERS` | `rigetti_quantum` |
| `COLLECTION_SCHEDULER_ENABLED` | `true` |
| `RIGETTI_ISA_CACHE_SECONDS` | `45` |

**DB actions:** purge mock catalog + non–Rigetti backends, resolve orphan alerts, dedupe open alerts, run discovery.

## What is real on screen

- Cepheus topology, coupling graph, partial T1/T2/readout from **public QCS ISA** (poll ~45s).
- Advisory router RED/YELLOW/GREEN/UNKNOWN — **your rules**, not Rigetti ops console.
- Quarantine — **DB advisory only**; does not change QCS scheduling.

## What to say out loud (not bugs)

- **Empty jobs / null queue** on Cepheus — QCS public OpenAPI has no queue API (`rigetti_adapter.get_jobs` → `[]`).
- **Many UNKNOWN qubits** — ISA lacks benchmarks for every node; router never fakes GREEN without T1.
- **108 vs 107 nodes** — topology from ISA; validation in `rigetti_isa_validation.py`.

## Do not show without disclaimer

- Multi-vendor mock fleet (IBM Aspen queue depths).
- Federated mesh, ML anomaly “AI” story (EWMA v1 only).
- Braket/Azure/Google admin stubs.
- QRP `#/offerings`, `#/facilities` (not implemented).

## 20-minute talk track

1. Platform health — Rigetti collector **live**, scheduler cadence.
2. Inventory — `Cepheus-1-108Q`, lineage live badge.
3. Backend workspace — connectivity map, calibration age, qubit table (UNKNOWN explained).
4. Resource health — router reasons; quarantine disclaimer.
5. Compare — single-backend routing profile if one Rigetti backend.
6. Alerts — scope banner; no ghost `rigetti_*` IDs.
7. QRP (if bundled) — inventory + reservations on **implemented** routes only.
8. Close — coverage table: what QCS gives vs what TeleScope adds (alerts, audit, governance).

## Pre-flight checklist

- [ ] `bash scripts/rigetti_demo_prep.sh` exit 0; fleet lists Cepheus backend id.
- [ ] No orphan alert banner on `/app/alerts`.
- [ ] Admin → Rules: test rules hidden; delete `e2e_rule_*` if any.
- [ ] Admin → Users: test accounts hidden (default).
- [ ] `pytest tests/test_rigetti_demo_prep.py tests/test_bengaluru_rigetti_spec.py -q`
- [ ] Restart API after `.env` write.

## Security (internet-facing)

Use `docs/security/EVENT_DEMO_CHECKLIST.md` — not the same as `vm-demo-env.sh` (which enables mock hybrid for lab).

## QRP pitch line

QRP governs inventory, reservations, policies, and audit; TeleScope feeds observability. Offerings/facility modules are **roadmap**, not demo routes.