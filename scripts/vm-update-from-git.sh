#!/usr/bin/env bash
# VM / lab: pull latest, migrate DB, rebuild frontend, restart API (+ optional nginx).
# Usage (repo root on Ubuntu demo VM):
#   git pull --ff-only origin main
#   bash scripts/vm-update-from-git.sh
# Options:
#   VM_BRANCH=main     git branch to pull
#   VM_NGINX=1         run setup-nginx-host.sh after build (default 1)
#   VM_DEMO_ENV=1      apply demo .env keys like vm-demo-restart.sh (default 0)
#   VM_ENSURE_REDIS=1  provision local Redis and update .env (default 0)
#   SKIP_TESTS=1       skip pytest + frontend vitest
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"
BRANCH="${VM_BRANCH:-main}"
RUN_NGINX="${VM_NGINX:-1}"
RUN_DEMO_ENV="${VM_DEMO_ENV:-0}"
SKIP_TESTS="${SKIP_TESTS:-0}"

if [[ "$(git branch --show-current)" != "$BRANCH" ]]; then
  echo "FAIL: switch to $BRANCH in the VM checkout before updating." >&2
  exit 1
fi
if ! git -c core.fileMode=false diff --quiet HEAD --; then
  echo "FAIL: tracked local edits; review git status and resolve them before updating." >&2
  exit 1
fi

echo "==> Sync origin/$BRANCH"
updater_path=scripts/vm-update-from-git.sh
previous_updater="$(git rev-parse "HEAD:$updater_path")"
git -c core.fileMode=false pull --ff-only origin "$BRANCH"
if [[ "$(git rev-parse HEAD)" != "$(git rev-parse FETCH_HEAD)" ]]; then
  echo "FAIL: checkout has local commits not present on origin/$BRANCH." >&2
  exit 1
fi
if [[ "$previous_updater" != "$(git rev-parse "HEAD:$updater_path")" ]]; then
  exec bash "$ROOT/$updater_path"
fi
REVISION="$(git rev-parse --short HEAD)"
echo "==> Deploying Git revision $REVISION from $ROOT"

# shellcheck source=scripts/vm-demo-env.sh
source "${ROOT}/scripts/vm-demo-env.sh"
activate_python_venv "$ROOT"
REQ="${ROOT}/backend/requirements.txt"
if [[ -f "$REQ" ]]; then
  echo "==> Python deps ($REQ)"
  python -m pip install -q -r "$REQ"
fi

export PYTHONPATH="${ROOT}"
echo "==> Frontend build"
cd "${ROOT}/frontend"
if [[ -f package-lock.json ]]; then
  npm ci --include=dev
else
  npm install --include=dev
fi
npm run build
cd "$ROOT"

if [[ "$SKIP_TESTS" != "1" ]]; then
  echo "==> Tests (quick)"
  DATABASE_URL=sqlite:///:memory: python -m pytest tests/test_bootstrap_security.py tests/test_incidents_list_batch.py tests/test_password_reset_ttl.py tests/test_password_policy.py tests/test_placement_advisor.py tests/test_resources_qpus.py tests/test_prometheus_metrics.py tests/test_temporal_replay.py -q
  (cd frontend && npm test)
fi

echo "==> Alembic migrate"
python -m alembic upgrade head

if [[ "$RUN_DEMO_ENV" == "1" ]]; then
  echo "==> demo .env (mock data + bootstrap accounts)"
  apply_vm_demo_env "$ROOT"
elif [[ "${VM_ENSURE_REDIS:-0}" == "1" ]]; then
  # shellcheck source=scripts/vm-ensure-redis-cache.sh
  source "${ROOT}/scripts/vm-ensure-redis-cache.sh"
  echo "==> Redis / Valkey cache"
  ensure_redis_cache "$ROOT"
fi

echo "==> Restart API"
restart_uvicorn "$ROOT" || {
  echo "WARN: API did not become healthy; see .backend.log" >&2
  exit 1
}
verify_api_direct || exit 1
curl -fsS -m 5 -o /dev/null http://127.0.0.1:8000/healthz

if [[ "$RUN_NGINX" == "1" ]]; then
  echo "==> nginx static + proxy"
  NGINX_USE_PREBUILT=1 FORCE_FREE_PORT=1 bash "${ROOT}/scripts/setup-nginx-host.sh"
else
  echo "==> VM_NGINX=0: built frontend/dist; frontend was not published."
fi

if [[ -f "${ROOT}/.env" ]] && ! grep -Eq '^SECRET_KEY=.{16,}' "${ROOT}/.env"; then
  echo "WARN: SECRET_KEY in .env is missing or short; set a long random value (sealed secrets and TOTP depend on it)." >&2
fi
echo "Grafana dashboard: deployment/grafana/qtelescope-fleet.json (scrape /metrics with METRICS_TOKEN)"

echo ""
echo "Done. Git revision: $REVISION"
echo "Demo reset .env: VM_DEMO_ENV=1 ./scripts/vm-update-from-git.sh"
