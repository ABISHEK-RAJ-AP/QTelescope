#!/usr/bin/env bash
# VM gate: prebuilt SPA must exist before nginx deploy (see deployment/VM-README.md).
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIST="$ROOT/frontend/dist/index.html"
if [[ ! -f "$DIST" ]]; then
  echo "FAIL: missing $DIST — run: cd frontend && npm ci && npm run build" >&2
  exit 1
fi
if [[ "$(wc -c <"$DIST")" -lt 200 ]]; then
  echo "FAIL: $DIST too small — corrupt build?" >&2
  exit 1
fi
echo "OK: frontend dist present ($(wc -c <"$DIST") bytes index.html)"