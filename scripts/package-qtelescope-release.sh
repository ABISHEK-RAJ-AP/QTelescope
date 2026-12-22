#!/usr/bin/env bash
# Source-only Q-TeleScope bundle (no markdown, no agent/cursor trees, no node_modules/venv).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DATE_TAG="$(date +%Y%m%d)"
REV="$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo unknown)"
STAGE="$(mktemp -d)"
NAME="Q-TeleScope"
DEST="$STAGE/$NAME"
OUT="${1:-$HOME/Desktop/${NAME}-${DATE_TAG}.zip}"

RSYNC_COMMON=(
  -a
  --exclude='.git'
  --exclude='*.md'
  --exclude='*.MD'
  --exclude='.cursor'
  --exclude='.agents'
  --exclude='.planning'
  --exclude='.claude'
  --exclude='.codex'
  --exclude='graphify-out'
  --exclude='node_modules'
  --exclude='.venv'
  --exclude='venv'
  --exclude='__pycache__'
  --exclude='.pytest_cache'
  --exclude='.env'
  --exclude='.env.hunt*'
  --exclude='*.log'
  --exclude='.pgdata'
  --exclude='.redis-data'
  --exclude='SKILL.md'
  --exclude='AGENTS.md'
  --exclude='CLAUDE.md'
)

mkdir -p "$DEST"

for d in app alembic config deployment; do
  [[ -d "$ROOT/$d" ]] && rsync "${RSYNC_COMMON[@]}" "$ROOT/$d/" "$DEST/$d/"
done

rsync "${RSYNC_COMMON[@]}" "$ROOT/backend/" "$DEST/backend/"
rsync "${RSYNC_COMMON[@]}" "$ROOT/frontend/" "$DEST/frontend/"
mkdir -p "$DEST/apps"
rsync "${RSYNC_COMMON[@]}" "$ROOT/apps/shared/" "$DEST/apps/shared/"

mkdir -p "$DEST/data"
rsync -a "$ROOT/data/.gitkeep" "$DEST/data/" 2>/dev/null || true
[[ -f "$ROOT/data/governance_reservations.json" ]] && cp "$ROOT/data/governance_reservations.json" "$DEST/data/"

mkdir -p "$DEST/scripts/lib"
for f in start-dev.sh start-qtelescope-demo.sh Start-QTeleScope.ps1 Start-QTeleScope.cmd \
  local-lab-restart.sh ingest_live_fleet.py install-qtelescope-demo-launcher.sh start-local-infra.sh setup-local-infra.sh \
  run-backend.sh dev-up.sh _dev-env.sh _path-bootstrap.sh verify-stack.sh \
  setup-nginx-host.sh preview-with-api.sh seed_demo_fleet.py refresh_demo_fleet.py \
  migrate_sqlite_to_postgres.py init_timescale_hypertables.py backup_postgres.sh \
  backup_sqlite.sh run-dependency-audit.sh scan-default-secrets.sh diagnose-demo-stack.sh \
  performance-smoke.sh lan-access-check.sh vm-update-from-git.sh; do
  [[ -f "$ROOT/scripts/$f" ]] && cp "$ROOT/scripts/$f" "$DEST/scripts/"
done
[[ -d "$ROOT/scripts/lib" ]] && rsync "${RSYNC_COMMON[@]}" "$ROOT/scripts/lib/" "$DEST/scripts/lib/"
[[ -d "$ROOT/scripts/db" ]] && rsync "${RSYNC_COMMON[@]}" "$ROOT/scripts/db/" "$DEST/scripts/db/"

for f in alembic.ini LICENSE .dockerignore .env.example .env.production.example; do
  [[ -f "$ROOT/$f" ]] && cp "$ROOT/$f" "$DEST/"
done
for f in docker-compose.yml docker-compose.dev.yml docker-compose.postgres.yml docker-compose.timescale.yml docker-compose.airgap.yml; do
  [[ -f "$ROOT/$f" ]] && cp "$ROOT/$f" "$DEST/"
done

# Scrub anything that slipped through
find "$DEST" -type f \( -name '*.md' -o -name 'AGENTS.md' -o -name 'CLAUDE.md' -o -name 'SKILL.md' \) -delete 2>/dev/null || true
find "$DEST" -type d \( -name '.cursor' -o -name '.agents' -o -name '.planning' -o -name 'graphify-out' \) -exec rm -rf {} + 2>/dev/null || true

cat >"$DEST/VERSION.txt" <<EOF
Q-TeleScope source bundle
Git revision: $REV
Packaged: $(date -Iseconds)
EOF

cat >"$DEST/INSTALL.txt" <<'EOF'
Q-TeleScope — installation (development)

Requirements:
  - Python 3.10+ with venv
  - Node.js 18+ and npm
  - Optional: PostgreSQL 15+ and Redis for production-like local stack

VIP / localhost demo (Linux / macOS):
  bash scripts/start-qtelescope-demo.sh
  (or: bash scripts/install-qtelescope-demo-launcher.sh then double-click desktop icon)

VIP / localhost demo (Windows):
  Double-click scripts/Start-QTeleScope.cmd (WSL or Git Bash required for full seeded demo)

Dev mode (separate terminals, no demo trim):
  bash scripts/start-dev.sh
  Opens API on http://127.0.0.1:8000 and UI on http://127.0.0.1:5173
  Login (demo): admin / quantum2026

Without Postgres, start-dev falls back to SQLite under data/ (created on first run).
Seed demo fleet data: python scripts/seed_demo_fleet.py (with venv active, PYTHONPATH=.).

Docker:
  docker compose -f docker-compose.dev.yml up

Frontend only (after npm install in frontend/):
  cd frontend && npm install && npm run dev

Production build:
  cd frontend && npm install && npm run build
  Serve frontend/dist behind your reverse proxy; run API with uvicorn app.main:app.
EOF

rm -f "$OUT"
python3 - "$STAGE/$NAME" "$OUT" <<'PY'
import os
import sys
import zipfile

src_root, out_path = sys.argv[1], sys.argv[2]
skip_names = {".cursor", ".agents", ".planning", "graphify-out", "node_modules", ".venv", "venv", "__pycache__", ".pytest_cache"}
skip_suffixes = (".md", ".MD")

with zipfile.ZipFile(out_path, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:
    for dirpath, dirnames, filenames in os.walk(src_root):
        dirnames[:] = [d for d in dirnames if d not in skip_names]
        for fn in filenames:
            if fn.endswith(skip_suffixes) or fn in ("AGENTS.md", "CLAUDE.md", "SKILL.md"):
                continue
            full = os.path.join(dirpath, fn)
            arc = os.path.relpath(full, os.path.dirname(src_root))
            zf.write(full, arc)
PY

rm -rf "$STAGE"
echo "Created: $OUT"
du -h "$OUT"