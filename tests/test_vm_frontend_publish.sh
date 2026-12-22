#!/usr/bin/env bash
# Run after npm run build in frontend/. No nginx, sudo access, or network needed.
set -euo pipefail
cd "$(dirname "$0")/.."
export BUILD_DIST="$PWD/frontend/dist"
test -s "$BUILD_DIST/index.html"

nginx() { :; }
sudo() { :; }
ss() { :; }
pkill() { :; }
sleep() { :; }
npm() { echo "unexpected rebuild" >&2; return 1; }
curl() {
  local url="${!#}"
  case "$url" in
    */healthz) printf 'ok\n' ;;
    */index.html)
      if [[ "$SCENARIO" == stale-index ]]; then printf 'stale\n'
      else cat "$BUILD_DIST/index.html"; fi ;;
    */assets/*)
      if [[ "$SCENARIO" == stale-asset ]]; then printf 'stale\n'
      else cat "$BUILD_DIST/assets/${url##*/}"; fi ;;
    */api/v1/auth/config-status)
      if [[ " $* " == *' -w '* ]]; then printf '200'
      else printf '{"enable_mock_data":false}\n'; fi ;;
    *) return 1 ;;
  esac
}
export -f nginx sudo ss pkill sleep npm curl
export NGINX_USE_PREBUILT=1

output="$(SCENARIO=ok bash scripts/setup-nginx-host.sh 2>&1)"
[[ "$output" == *'(matches frontend/dist)'* ]]

for scenario in stale-index stale-asset; do
  if output="$(SCENARIO="$scenario" bash scripts/setup-nginx-host.sh 2>&1)"; then
    echo "Expected publish verification to fail for $scenario" >&2
    exit 1
  fi
  case "$scenario" in
    stale-index) [[ "$output" == *'index.html is not the index'* ]] ;;
    stale-asset) [[ "$output" == *'missing or does not match the build'* ]] ;;
  esac
done
echo "VM publish verification passed (current build, stale HTML, stale JS)"
