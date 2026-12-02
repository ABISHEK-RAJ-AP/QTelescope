#!/usr/bin/env bash
# Rigetti 108Q credible demo prep (env + fleet). Run from repo root on the VM before external demo.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
export PYTHONPATH="$ROOT"
# shellcheck source=scripts/vm-demo-env.sh
source "${ROOT}/scripts/vm-demo-env.sh"
load_env_file "${ROOT}/.env"
activate_python_venv "$ROOT"
PY="$(command -v python3 || command -v python)"
exec "$PY" "${ROOT}/scripts/rigetti_demo_prep.py" "$@"