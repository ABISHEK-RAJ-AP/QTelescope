#!/usr/bin/env bash
# VM / lab: pull latest, migrate DB, rebuild frontend, restart API (+ optional nginx).
# Usage (repo root on Ubuntu demo VM):
#   chmod +x scripts/vm-update-from-git.sh
#   ./scripts/vm-update-from-git.sh
# Options:
#   VM_BRANCH=main     git branch to pull
#   VM_NGINX=1         run setup-nginx-host.sh after build (default 1)
#   VM_DEMO_ENV=1      apply demo .env keys like vm-demo-restart.sh (default 0)
#   SKIP_TESTS=1       skip pytest + frontend vitest
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
BRANCH="${VM_BRANCH:-main}"
RUN_NGINX="${VM_NGINX:-1}"
RUN_DEMO_ENV="${VM_DEMO_ENV:-0}"
SKIP_TESTS="${SKIP_TESTS:-0}"

echo "==> git pull ($BRANCH)"
git fetch origin "$BRANCH"
# Lab VMs often dirty scripts/vm-demo-env.sh; remote wins so --ff-only can proceed.
VM_SCRIPTS=(
  scripts/_dev-env.sh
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

chmod +x scripts/*.sh 2>/dev/null || true

REQ="${ROOT}/backend/requirements.txt"
if [[ -f "$REQ" ]]; then
  echo "==> Python deps ($REQ)"
  if [[ -d .venv ]]; then
    # shellcheck disable=SC1091
    source .venv/bin/activate
  elif [[ -d venv ]]; then
    # shellcheck disable=SC1091
    source venv/bin/activate
  fi
  pip install -q -r "$REQ"
fi

echo "==> Alembic migrate"
export PYTHONPATH="${ROOT}"
if command -v alembic >/dev/null 2>&1; then
  alembic upgrade head
else
  python -m alembic upgrade head
fi

echo "==> Frontend build"
cd "${ROOT}/frontend"
if [[ -f package-lock.json ]]; then
  npm ci
else
  npm install
fi
npm run build
cd "$ROOT"

if [[ "$SKIP_TESTS" != "1" ]]; then
  echo "==> Tests (quick)"
  python -m pytest tests/test_bootstrap_security.py tests/test_incidents_list_batch.py tests/test_password_reset_ttl.py tests/test_password_policy.py tests/test_placement_advisor.py tests/test_resources_qpus.py tests/test_prometheus_metrics.py -q || true
  (cd frontend && npm run test) || true
fi

# shellcheck source=scripts/vm-ensure-redis-cache.sh
source "${ROOT}/scripts/vm-ensure-redis-cache.sh"
echo "==> Redis / Valkey cache"
ensure_redis_cache "$ROOT" || true

if [[ "$RUN_DEMO_ENV" == "1" ]]; then
  # shellcheck source=scripts/vm-demo-env.sh
  source "${ROOT}/scripts/vm-demo-env.sh"
  echo "==> demo .env (mock data + bootstrap accounts)"
  apply_vm_demo_env "$ROOT"
fi

# shellcheck source=scripts/vm-demo-env.sh
source "${ROOT}/scripts/vm-demo-env.sh"
echo "==> Restart API"
restart_uvicorn "$ROOT" || {
  echo "WARN: API did not become healthy; see .backend.log" >&2
  exit 1
}
verify_api_direct || exit 1

if [[ "$RUN_NGINX" == "1" ]] && [[ -x "${ROOT}/scripts/setup-nginx-host.sh" ]]; then
  echo "==> nginx static + proxy"
  FORCE_FREE_PORT=1 "${ROOT}/scripts/setup-nginx-host.sh"
  verify_nginx_api_proxy "${NGINX_PORT:-4173}" || exit 1
fi

echo "==> Health check"
sleep 1
STACK_VERIFY_SKIP_INFRA="${STACK_VERIFY_SKIP_INFRA:-1}" NGINX_PORT="${NGINX_PORT:-4173}" "${ROOT}/scripts/verify-stack.sh"

echo "==> Extra checks"
API="http://127.0.0.1:8000"
for p in healthz readyz; do
  printf '%s: ' "$p"; curl -s -m 5 -o /dev/null -w '%{http_code}\n' "$API/$p" || echo fail
done
if [[ -f "${ROOT}/.env" ]] && ! grep -Eq '^SECRET_KEY=.{16,}' "${ROOT}/.env"; then
  echo "WARN: SECRET_KEY in .env is missing or short; set a long random value (sealed secrets and TOTP depend on it)." >&2
fi
echo "Grafana dashboard: deployment/grafana/qtelescope-fleet.json (scrape /metrics with METRICS_TOKEN)"

echo ""
echo "Done. Hard-refresh browser (Ctrl+Shift+R)."
echo "Demo reset .env: VM_DEMO_ENV=1 ./scripts/vm-update-from-git.sh"
