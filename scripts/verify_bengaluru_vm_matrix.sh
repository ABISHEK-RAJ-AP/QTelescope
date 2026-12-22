#!/usr/bin/env bash
# Bengaluru 51-case matrix — VM curl checks (cases 41, 42, 43, 50, 51).
# Expect: production-hardened API (monitoring-only on, development router omitted).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BASE_URL="${TELESCOPE_API_URL:-http://127.0.0.1:8000}"
API="${BASE_URL%/}/api/v1"
OUT_DIR="${TELESCOPE_QA_OUT:-$ROOT/artifacts/qa/vm-matrix}"
TS="$(date -u +%Y%m%dT%H%M%SZ)"
LOG="$OUT_DIR/vm-matrix-${TS}.log"
ZIP_TMP="$OUT_DIR/evidence-${TS}.zip"

mkdir -p "$OUT_DIR"
: >"$LOG"

FAIL=0
CURL_AUTH=()
CURL_ROLE=()

if [[ -n "${TELESCOPE_BEARER_TOKEN:-}" ]]; then
  CURL_AUTH=(-H "Authorization: Bearer ${TELESCOPE_BEARER_TOKEN}")
elif [[ "${TELESCOPE_VM_LAB_HEADERS:-}" == "1" ]]; then
  # Lab only: server must have REQUIRE_API_AUTH=false and ENFORCE_RBAC=false.
  CURL_ROLE=(-H "X-User-Role: Operator")
fi

log() {
  echo "$*" | tee -a "$LOG"
}

http_code() {
  curl -sS -o /dev/null -w '%{http_code}' "$@"
}

json_post() {
  local url="$1"
  local body="$2"
  local out="$3"
  curl -sS -X POST "$url" \
    -H 'Content-Type: application/json' \
    "${CURL_AUTH[@]}" "${CURL_ROLE[@]}" \
    -d "$body" -o "$out" -w '%{http_code}'
}

log "=== Bengaluru VM matrix curl ==="
log "base_url=$BASE_URL"
log "git_sha=$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo unknown)"
log ""

# --- Case 50: prebuilt UI ---
if "$ROOT/scripts/verify_ui_bundle.sh" >>"$LOG" 2>&1; then
  log "CASE50 PASS frontend dist present"
else
  log "CASE50 FAIL see log (run: cd frontend && npm ci && npm run build)"
  FAIL=1
fi

# --- Live probe ---
LIVE_CODE="$(http_code "${API}/health/live")"
if [[ "$LIVE_CODE" == "200" ]]; then
  log "PRECHECK PASS /health/live HTTP 200"
else
  log "PRECHECK FAIL /health/live HTTP $LIVE_CODE (start uvicorn on $BASE_URL)"
  FAIL=1
fi

# --- Case 41: compile API not mounted (monitoring-only prod) ---
C41_CODE="$(http_code -X POST "${API}/circuits/vm-case41-nonexistent/compile" \
  -H 'Content-Type: application/json' \
  "${CURL_AUTH[@]}" "${CURL_ROLE[@]}" \
  -d '{"project_id":"vm","transpile_config":{}}')"
if [[ "$C41_CODE" == "404" ]]; then
  log "CASE41 PASS compile route absent HTTP 404"
else
  log "CASE41 FAIL expected HTTP 404 got $C41_CODE (ENVIRONMENT=production + monitoring-only?)"
  FAIL=1
fi

# --- Case 42: dispatch blocked ---
C42_BODY="$OUT_DIR/case42-body.json"
C42_CODE="$(json_post \
  "${API}/workloads/wl-vm-case42/dispatch-attempts" \
  '{"idempotency_key":"vm-case42","execution_class":"simulated","backend_id":"rigetti_cepheus_1_108q"}' \
  "$C42_BODY")"
if [[ "$C42_CODE" == "403" ]] && grep -q 'QTELESCOPE_MONITORING_ONLY' "$C42_BODY" 2>/dev/null; then
  log "CASE42 PASS dispatch blocked HTTP 403"
else
  log "CASE42 FAIL expected 403 + monitoring-only detail; HTTP $C42_CODE body=$(cat "$C42_BODY" 2>/dev/null || true)"
  FAIL=1
fi

# --- Case 43: evidence ZIP ---
if [[ ${#CURL_AUTH[@]} -eq 0 && ${#CURL_ROLE[@]} -eq 0 ]]; then
  log "CASE43 SKIP set TELESCOPE_BEARER_TOKEN (prod) or TELESCOPE_VM_LAB_HEADERS=1 (lab)"
else
  C43_BODY="$OUT_DIR/case43-create.json"
  C43_CODE="$(json_post "${API}/evidence/snapshots" '{}' "$C43_BODY")"
  if [[ "$C43_CODE" != "200" && "$C43_CODE" != "201" ]]; then
    log "CASE43 FAIL create snapshot HTTP $C43_CODE body=$(cat "$C43_BODY")"
    FAIL=1
  else
    SNAPSHOT_ID="$(python3 -c "import json; print(json.load(open('$C43_BODY'))['snapshot_id'])")"
    DL_CODE="$(http_code -o "$ZIP_TMP" "${API}/evidence/snapshots/${SNAPSHOT_ID}/download" \
      "${CURL_AUTH[@]}" "${CURL_ROLE[@]}")"
    if [[ "$DL_CODE" != "200" ]]; then
      log "CASE43 FAIL download HTTP $DL_CODE"
      FAIL=1
    else
      python3 - "$ZIP_TMP" <<'PY'
import json, sys, zipfile
path = sys.argv[1]
required = {"manifest.json", "scope.json", "data_quality.json", "backends.json"}
with zipfile.ZipFile(path) as zf:
    names = set(zf.namelist())
    missing = required - names
    if missing:
        raise SystemExit(f"missing zip entries: {sorted(missing)}")
    scope = json.loads(zf.read("scope.json"))
    pc = scope.get("period_classification")
    if pc not in ("complete", "partial", "stale", "unavailable"):
        raise SystemExit(f"bad period_classification: {pc!r}")
    manifest = json.loads(zf.read("manifest.json"))
    if "files" not in manifest or "backends.json" not in manifest.get("files", {}):
        raise SystemExit("manifest.files missing backends.json hash")
print("ok")
PY
      if [[ $? -eq 0 ]]; then
        log "CASE43 PASS evidence ZIP complete snapshot_id=$SNAPSHOT_ID zip=$ZIP_TMP"
      else
        log "CASE43 FAIL ZIP content check"
        FAIL=1
      fi
    fi
  fi
fi

# --- Case 51: break-it (manual) ---
log ""
log "CASE51 MANUAL — block egress to QCS (iptables or unplug), run Rigetti collect, confirm:"
log "  - modality_extensions.isa_stale or lineage replay/stub in API"
log "  - no fabricated calibration timestamps (freshness Unknown)"
log "  Record operator + date in docs/qa/BENGALURU_51_CASE_MATRIX.md"

log ""
if [[ "$FAIL" -eq 0 ]]; then
  log "VM matrix curl: PASS (automated rows; attach $LOG for sign-off)"
  exit 0
fi
log "VM matrix curl: FAIL (see $LOG)"
exit 1