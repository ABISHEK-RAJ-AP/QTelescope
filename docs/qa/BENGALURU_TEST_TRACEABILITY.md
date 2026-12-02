# Bengaluru Rigetti test traceability

Automated: `pytest tests/test_bengaluru_rigetti_spec.py tests/test_rigetti_qcs_isa.py tests/test_health_vector.py`

| # | Topic | Automated | Notes |
|---|--------|-----------|-------|
| 1–8 | Inventory / topology / gates / family | Partial | `rigetti_isa_validation.py`, `test_bengaluru_rigetti_spec.py` TC01–TC08 |
| 9–16 | T1/T2 / freshness | Partial | Parser tests; **calibration staleness by ISA timestamp** needs collector + DB rows (manual) |
| 17–22 | fRB / readout | Partial | Dead fRB excluded (TC18); simultaneous vs isolated RB **not in public ISA parser yet** |
| 23–28 | fCZ / 2Q | Partial | CZ fidelity parsed when present; 2Q health vector still DB gate telemetry |
| 29–34 | Health scoring | Partial | `test_health_vector.py` + TC29–TC31; backend aggregation in `health_vector_builder.py` |
| 35–38 | Queue / jobs | Partial | TC35; Rigetti jobs remain `[]` (no public jobs API) |
| 39–43 | ISA failure | Partial | Stale cache flagged in `modality_extensions.isa_stale`; **no Aspen adapter fallback** |
| 44–48 | Admin hide | **Not implemented** | No `is_hidden` on `BackendModel` yet |
| 49–51 | Break-it | Partial | TC49; export/PDF labelling in reports (separate audit) |

Run on VM after pull:

```bash
pytest tests/test_bengaluru_rigetti_spec.py -q
bash scripts/ensure_demo_fleet.sh   # demo catalog
python scripts/refresh_demo_fleet.py --force   # live Rigetti + mock
```