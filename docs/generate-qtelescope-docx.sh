#!/usr/bin/env bash
# Regenerate Q-TeleScope Word documentation from Markdown sources.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DIAG="${ROOT}/docs/diagrams"
MM="${DIAG}/qtelescope-system-architecture.mmd"
PNG="${DIAG}/qtelescope-system-architecture.png"

if [[ -f "$MM" ]] && command -v npx >/dev/null 2>&1; then
  npx -y @mermaid-js/mermaid-cli@11 -i "$MM" -o "$PNG" -b transparent >/dev/null 2>&1 || true
fi

render() {
  local src="$1"
  local out="$2"
  local title="$3"
  pandoc "$src" -o "$out" \
    --from markdown+yaml_metadata_block \
    --toc \
    --toc-depth=2 \
    --standalone \
    --resource-path="${ROOT}/docs" \
    --metadata title="$title"
  echo "Wrote ${out}"
}

render "${ROOT}/docs/Q-TeleScope-Product-Documentation.md" \
  "${ROOT}/docs/Q-TeleScope-Product-Documentation.docx" \
  "Q-TeleScope Product Documentation"

render "${ROOT}/docs/Q-TeleScope-Technical-Write-Up.md" \
  "${ROOT}/docs/Q-TeleScope-Technical-Write-Up.docx" \
  "Q-TeleScope Technical Write-Up"

render "${ROOT}/docs/Q-TeleScope-VIP-Demo-Script.md" \
  "${ROOT}/docs/Q-TeleScope-VIP-Demo-Script.docx" \
  "Q-TeleScope VIP Demo Script"