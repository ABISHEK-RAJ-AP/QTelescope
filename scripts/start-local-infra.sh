#!/usr/bin/env bash
# User-space or system Postgres + Redis. No sudo when using .pgdata.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
# shellcheck source=scripts/lib/local-infra.sh
source "${ROOT}/scripts/lib/local-infra.sh"
qt_prepend_miniforge_path

PGDATA="${PGDATA:-$ROOT/.pgdata}"
REDIS_DIR="${REDIS_DIR:-$ROOT/.redis-data}"
mkdir -p "$REDIS_DIR"

envf="${ROOT}/.env"
db_url="$(qt_read_env_key "$envf" DATABASE_URL)"
if [[ "$db_url" == postgresql* ]]; then
  read -r host port user <<<"$(qt_pg_endpoint_from_url "$db_url")"
  if qt_postgres_ready_at "$host" "$port" "$user"; then
    if qt_redis_ready || qt_cache_disabled_in_env "$envf"; then
      echo "PostgreSQL: ${host}:${port} (from DATABASE_URL)"
      echo "Redis: ok or cache disabled"
      exit 0
    fi
  fi
fi

if qt_postgres_ready_at 127.0.0.1 5432 postgres && qt_redis_ready; then
  echo "PostgreSQL: 127.0.0.1:5432 (system)"
  echo "Redis: redis://127.0.0.1:6379/0"
  exit 0
fi

if [[ ! -f "$PGDATA/PG_VERSION" ]]; then
  echo "Run setup first: scripts/setup-local-infra.sh" >&2
  echo "On nginx demo VM use: scripts/vm-demo-restart.sh" >&2
  exit 1
fi

if ! pg_isready -h localhost -p 5432 -U postgres >/dev/null 2>&1; then
  pg_ctl -D "$PGDATA" -l "$PGDATA/postgres.log" -o "-p 5432" start
fi

if ! redis-cli ping >/dev/null 2>&1; then
  redis-server --daemonize yes --port 6379 --dir "$REDIS_DIR" --logfile "$REDIS_DIR/redis.log"
fi

echo "PostgreSQL: postgresql://postgres:***@localhost:5432/quantum_telemetry"
echo "Redis: redis://localhost:6379/0"