#!/usr/bin/env bash
# Bengaluru automated pytest bundle → artifacts/qa/bengaluru-pytest.xml
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
mkdir -p artifacts/qa
python3 tools/verify_critical_fact_checks.py
python3 -m pytest \
  tests/test_bengaluru_rigetti_spec.py \
  tests/test_rigetti_qcs_isa.py \
  tests/test_health_vector.py \
  tests/test_audit_p0_regressions.py \
  tests/test_backend_queue_null_api.py \
  tests/test_dead_coupling_edge_alerts.py \
  tests/test_rigetti_lineage_auth.py \
  tests/test_fleet_visibility.py \
  tests/test_monitoring_only_api.py \
  tests/test_audit_critical_extract.py \
  tests/test_evidence_payload_scope.py \
  tests/test_federation_registry_prod.py \
  tests/test_anomaly_scan_scope.py \
  -q --junitxml=artifacts/qa/bengaluru-pytest.xml
echo "Wrote artifacts/qa/bengaluru-pytest.xml"
echo "Optional VM curl: TELESCOPE_BEARER_TOKEN=... ./scripts/verify_bengaluru_vm_matrix.sh"