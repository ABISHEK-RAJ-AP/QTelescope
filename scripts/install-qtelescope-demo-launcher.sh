#!/usr/bin/env bash
# Install double-click shortcut on the desktop (Linux). Re-run after moving the repo.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DESKTOP="${XDG_DESKTOP_DIR:-$HOME/Desktop}"
ENTRY="$DESKTOP/Q-TeleScope-Demo.desktop"
DEMO="$ROOT/scripts/start-qtelescope-demo.sh"

chmod +x "$DEMO" "$ROOT/scripts/local-lab-restart.sh" 2>/dev/null || true

cat >"$ENTRY" <<EOF
[Desktop Entry]
Version=1.0
Type=Application
Name=Q-TeleScope Demo
Comment=Localhost VIP demo — Postgres, API :8000, UI :5173 (admin / quantum2026)
Exec=/bin/bash -lc 'exec "$DEMO"'
Path=$ROOT
Terminal=true
Categories=Development;Science;
StartupNotify=true
EOF

chmod +x "$ENTRY"
if command -v gio >/dev/null 2>&1; then
  gio set "$ENTRY" metadata::trusted true 2>/dev/null || true
fi

echo "Installed: $ENTRY"
echo "Double-click «Q-TeleScope Demo» on your desktop."