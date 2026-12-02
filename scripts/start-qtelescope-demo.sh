#!/usr/bin/env bash
# One-shot localhost demo: infra, seeded fleet, API :8000, Vite :5173, smoke check, open browser.
# Double-click: scripts/Start-QTeleScope.ps1 (Windows/WSL) or install desktop via install-qtelescope-demo-launcher.sh
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# shellcheck source=/dev/null
source "$ROOT/scripts/lib/ensure-dev-path.sh"

CYAN='\033[1;36m'
RED='\033[1;31m'
RST='\033[0m'
say() { printf "${CYAN}[qtelescope-demo]${RST} %s\n" "$*"; }
die() {
  printf "${RED}[qtelescope-demo]${RST} %s\n" "$*" >&2
  if [[ -t 0 ]]; then
    read -r -p "Press Enter to close… " _
  fi
  exit 1
}

command -v npm >/dev/null || die "npm not found — install Node.js (nvm) and reopen."
command -v curl >/dev/null || die "curl not found."

if [[ ! -x "$ROOT/scripts/local-lab-restart.sh" ]]; then
  die "Missing scripts/local-lab-restart.sh"
fi

say "Starting Q-TeleScope local demo (this may take 1–3 minutes)…"
export LOCAL_DATA_MODE="${LOCAL_DATA_MODE:-demo}"
if ! bash "$ROOT/scripts/local-lab-restart.sh"; then
  die "local-lab-restart failed — see messages above (.backend.log, .frontend-dev.log)."
fi

LOGIN_URL="http://127.0.0.1:5173/"
if command -v xdg-open >/dev/null 2>&1; then
  xdg-open "$LOGIN_URL" >/dev/null 2>&1 &
elif command -v sensible-browser >/dev/null 2>&1; then
  sensible-browser "$LOGIN_URL" >/dev/null 2>&1 &
fi

echo ""
say "Ready for VIP / operator demo."
echo "  UI    $LOGIN_URL"
echo "  API   http://127.0.0.1:8000/api/v1"
echo "  Login admin / quantum2026"
echo "  Logs  $ROOT/.backend.log  $ROOT/.frontend-dev.log"
echo ""

if [[ "${QTELESCOPE_LAUNCHER_NO_PAUSE:-}" == "1" ]]; then
  exit 0
fi
if [[ -t 0 ]]; then
  read -r -p "Press Enter to close this window (API + UI keep running)… " _
fi