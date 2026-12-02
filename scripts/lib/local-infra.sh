# shellcheck shell=bash
# Postgres + Redis for local lab: system services, repo .pgdata, or Miniforge setup.
# Source from restart scripts; do not execute alone.

qt_miniforge_bin_dir() {
  if [[ -n "${MINIFORGE_BIN:-}" && -d "${MINIFORGE_BIN}" ]]; then
    printf '%s\n' "${MINIFORGE_BIN}"
    return 0
  fi
  if [[ -d "${HOME}/miniforge3/bin" ]]; then
    printf '%s\n' "${HOME}/miniforge3/bin"
    return 0
  fi
  return 1
}

qt_prepend_miniforge_path() {
  local bin
  if bin="$(qt_miniforge_bin_dir 2>/dev/null)"; then
    case ":${PATH:-}:" in
      *":${bin}:"*) ;;
      *) export PATH="${bin}:${PATH:-}" ;;
    esac
  fi
}

qt_pg_endpoint_from_url() {
  local url="${1:-}"
  python3 - "$url" <<'PY' 2>/dev/null || echo "127.0.0.1 5432 postgres"
import sys
from urllib.parse import urlparse
raw = (sys.argv[1] if len(sys.argv) > 1 else "").replace("+psycopg2", "", 1)
if not raw.startswith("postgresql"):
    print("127.0.0.1 5432 postgres")
    raise SystemExit(0)
u = urlparse(raw)
host = u.hostname or "127.0.0.1"
port = u.port or 5432
user = u.username or "postgres"
print(f"{host} {port} {user}")
PY
}

qt_postgres_ready_at() {
  local host="$1" port="$2" user="${3:-postgres}"
  command -v pg_isready >/dev/null 2>&1 || return 1
  pg_isready -h "$host" -p "$port" -U "$user" >/dev/null 2>&1
}

qt_redis_ready() {
  redis-cli ping 2>/dev/null | grep -q PONG
}

qt_cache_disabled_in_env() {
  local envf="${1:-}"
  [[ -f "$envf" ]] || return 1
  grep -qE '^CACHE_ENABLED=(false|0|no)' "$envf" 2>/dev/null
}

qt_read_env_key() {
  local envf="$1" key="$2"
  [[ -f "$envf" ]] || return 0
  grep -m1 "^${key}=" "$envf" 2>/dev/null | cut -d= -f2- || true
}

# Ensure Postgres (+ Redis unless cache off). Returns 0 when reachable.
qt_ensure_postgres_redis() {
  local ROOT="${1:?repo root}"
  local envf="${ROOT}/.env"
  qt_prepend_miniforge_path

  local db_url host port user
  db_url="$(qt_read_env_key "$envf" DATABASE_URL)"
  if [[ "$db_url" == postgresql* ]]; then
    read -r host port user <<<"$(qt_pg_endpoint_from_url "$db_url")"
    if qt_postgres_ready_at "$host" "$port" "$user"; then
      if qt_redis_ready || qt_cache_disabled_in_env "$envf"; then
        echo "PostgreSQL ready (${host}:${port}); Redis OK or cache disabled"
        return 0
      fi
      if command -v redis-server >/dev/null 2>&1; then
        REDIS_DIR="${REDIS_DIR:-$ROOT/.redis-data}"
        mkdir -p "$REDIS_DIR"
        redis-server --daemonize yes --port 6379 --dir "$REDIS_DIR" --logfile "$REDIS_DIR/redis.log" 2>/dev/null || true
      fi
      if qt_redis_ready || qt_cache_disabled_in_env "$envf"; then
        echo "PostgreSQL ready (${host}:${port}); Redis started or cache disabled"
        return 0
      fi
      echo "WARN: Postgres up but Redis not responding" >&2
    fi
  fi

  if qt_postgres_ready_at 127.0.0.1 5432 postgres && qt_redis_ready; then
    echo "System PostgreSQL + Redis on 127.0.0.1:5432 / :6379"
    return 0
  fi

  PGDATA="${PGDATA:-$ROOT/.pgdata}"
  export PGDATA
  if [[ -f "$PGDATA/PG_VERSION" ]]; then
    "${ROOT}/scripts/start-local-infra.sh"
    return $?
  fi

  local mamba="${MAMBA:-}"
  if [[ -z "$mamba" || ! -x "$mamba" ]]; then
    if command -v mamba >/dev/null 2>&1; then
      mamba="$(command -v mamba)"
    fi
  fi

  if [[ -n "$mamba" && -x "$mamba" ]]; then
    echo "==> One-time Miniforge Postgres + Redis (.pgdata under repo)"
    "${ROOT}/scripts/setup-local-infra.sh"
    "${ROOT}/scripts/start-local-infra.sh"
    return $?
  fi

  echo "ERROR: PostgreSQL/Redis not reachable and no repo .pgdata." >&2
  echo "  nginx :4173 VM:  ./scripts/vm-demo-restart.sh   (or ./scripts/vm-update-from-git.sh)" >&2
  echo "  Vite :5173 lab: install Miniforge to \$HOME/miniforge3, then scripts/setup-local-infra.sh" >&2
  echo "  Or set DATABASE_URL + QTELESCOPE_KEEP_DATABASE_URL=true with system Postgres/Redis" >&2
  return 1
}