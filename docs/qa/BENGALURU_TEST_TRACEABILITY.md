# Bengaluru Rigetti test traceability

Automated: `./scripts/run_bengaluru_qa_bundle.sh` (includes fact-check + junit).  
Fact-check only: `python3 tools/verify_critical_fact_checks.py`.  
Full verification narrative: `docs/audits/BENGALURU_VERIFICATION_REPORT.md`.

| # | Topic | Automated | Notes |
|---|--------|-----------|-------|
| 1–8 | Inventory / topology / gates / family | Partial | `rigetti_isa_validation.py`, `test_bengaluru_rigetti_spec.py` TC01–TC08 |
| 9–16 | T1/T2 / freshness | Partial | Parser tests; **calibration staleness by ISA timestamp** needs collector + DB rows (manual) |
| 17–22 | fRB / readout | Partial | Dead fRB excluded (TC18); simultaneous vs isolated RB **not in public ISA parser yet** |
| 23–28 | fCZ / 2Q | Partial | CZ fidelity parsed when present; 2Q health vector still DB gate telemetry |
| 29–34 | Health scoring | Partial | `test_health_vector.py` + TC29–TC31; backend aggregation in `health_vector_builder.py` |
| 35–38 | Queue / jobs | Partial | TC35; Rigetti jobs remain `[]` (no public jobs API) |
| 39–43 | ISA failure | Partial | Stale cache flagged in `modality_extensions.isa_stale`; **no Aspen adapter fallback** |
| 44–48 | Admin hide | **Partial (TC44 API)** | `is_hidden` + admin PATCH; UI matrix still manual |
| 49–51 | Break-it | Partial | TC49; export/PDF labelling in reports (separate audit) |

Site execution matrix (fill evidence columns): `docs/qa/BENGALURU_51_CASE_MATRIX.md`

VM curl log slot: `artifacts/qa/vm-matrix/vm-matrix-*.log` from `scripts/verify_bengaluru_vm_matrix.sh`

Critical audit rows CSV: `docs/audits/AUDIT_FINDINGS_CRITICAL_C01_C20.csv` (regenerate: `python3 tools/extract_audit_critical_findings.py`).

Run on VM after pull:

```bash
pytest tests/test_bengaluru_rigetti_spec.py -q
bash scripts/ensure_demo_fleet.sh   # demo catalog
python scripts/refresh_demo_fleet.py --force   # live Rigetti + mock
```