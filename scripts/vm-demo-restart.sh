#!/usr/bin/env bash
# Lab / demo VM: mock catalog + default admin/researcher login.
# VAPT later: use scripts/vm-vapt-restart.sh and set BLOCK_DEFAULT_BOOTSTRAP_CREDENTIALS=true.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
# shellcheck source=scripts/vm-demo-env.sh
source "${ROOT}/scripts/vm-demo-env.sh"

if [[ -d "${ROOT}/.git" ]]; then
  echo "==> git pull"
  BRANCH="${VM_BRANCH:-$(git branch --show-current)}"
  BRANCH="${BRANCH:-main}"
  git fetch origin "$BRANCH"
  VM_SCRIPTS=(
    scripts/vm-demo-env.sh
    scripts/vm-demo-restart.sh
    scripts/vm-update-from-git.sh
    scripts/vm-postgres-migrate.sh
    scripts/migrate_sqlite_to_postgres.py
  )
  if ! git diff --quiet -- "${VM_SCRIPTS[@]}" 2>/dev/null; then
    echo "==> discarding local edits on VM migration scripts (git stash if you need them)"
    git checkout -- "${VM_SCRIPTS[@]}" 2>/dev/null || true
  fi
  git pull --ff-only origin "$BRANCH" || {
    echo "WARN: ff-only pull failed; resolve conflicts manually" >&2
    echo "Tip: git stash push -m 'vm local' && git pull --ff-only origin $BRANCH" >&2
    exit 1
  }
else
  echo "==> No .git — skipping pull (VM zip bundle)"
fi

echo "==> demo .env (mock data + bootstrap accounts)"
apply_vm_demo_env "$ROOT"

echo "==> Stop foreign listeners on :8000 (QRP/other uvicorn)"
stop_foreign_api_port 8000

echo "==> Database migrate (Alembic)"
export PYTHONPATH="${ROOT}"
load_env_file "${ROOT}/.env"
activate_python_venv "$ROOT"
if command -v alembic >/dev/null 2>&1; then
  alembic upgrade head
else
  python -m alembic upgrade head
fi

echo "==> Restart API (must be up before nginx proxy check)"
restart_uvicorn "$ROOT" || exit 1
verify_api_direct || exit 1

echo "==> Frontend nginx (port ${NGINX_PORT:-4173})"
FORCE_FREE_PORT=1 "${ROOT}/scripts/setup-nginx-host.sh"
verify_nginx_api_proxy "${NGINX_PORT:-4173}" || exit 1

echo ""
echo "Demo login: admin / quantum2026  |  superadmin / quantum2026  |  user_researcher / quantum2026"
echo "Hybrid demo: Rigetti live QCS ISA poll; IBM/IonQ/C-DAC simulated. For VAPT: ENABLE_MOCK_DATA=false BLOCK_DEFAULT_BOOTSTRAP_CREDENTIALS=true"
STACK_VERIFY_SKIP_INFRA=1 NGINX_PORT="${NGINX_PORT:-4173}" "${ROOT}/scripts/verify-stack.sh"
