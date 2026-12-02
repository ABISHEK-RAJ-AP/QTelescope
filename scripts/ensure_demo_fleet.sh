#!/usr/bin/env bash
# Re-seed the four mock catalog backends after live purge or empty DB.
# Usage: bash scripts/ensure_demo_fleet.sh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

# shellcheck source=scripts/vm-demo-env.sh
source "${ROOT}/scripts/vm-demo-env.sh"

upsert_env() {
  local key="$1" val="$2"
  local envf="${ROOT}/.env"
  touch "$envf"
  if grep -qE "^${key}=" "$envf"; then
    sed -i "s|^${key}=.*|${key}=${val}|" "$envf"
  else
    printf '%s=%s\n' "$key" "$val" >>"$envf"
  fi
}

echo "==> Demo fleet mode (.env)"
upsert_env ENABLE_MOCK_DATA true
upsert_env HYBRID_DEMO_ENABLED true
upsert_env DEMO_LIVE_PROVIDERS rigetti_quantum
upsert_env BOOTSTRAP_DISCOVERY_ON_EMPTY true

export PYTHONPATH="$ROOT"
load_env_file "${ROOT}/.env"
activate_python_venv "$ROOT"

PY="$(command -v python)"
echo "==> refresh_demo_fleet --force"
"$PY" "${ROOT}/scripts/refresh_demo_fleet.py" --force
echo "==> enrich_local_demo_telemetry"
"$PY" "${ROOT}/scripts/enrich_local_demo_telemetry.py" || true

if command -v alembic >/dev/null 2>&1; then
  alembic upgrade head
else
  "$PY" -m alembic upgrade head
fi

echo "==> Expected mock backends: ibm_brisbane rigetti_aspen_m3 ionq_forte cdac_qsim_param"
echo "Done. Hard-refresh UI or restart API if fleet list is still stale."