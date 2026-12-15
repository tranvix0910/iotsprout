#!/usr/bin/env bash
# Compiles packages/sim-core/test/fixtures/*.ino to .hex through the compiler service.
# Start the service first (docker compose up), then: scripts/build-fixtures.sh [URL] [DIR]
set -euo pipefail
URL="${1:-http://127.0.0.1:8010}"
DIR="$(cd "${2:-$(dirname "$0")/../packages/sim-core/test/fixtures}" && pwd)"

for ino in "$DIR"/*.ino; do
  out="${ino%.ino}.hex"
  resp=$(jq -n --rawfile code "$ino" '{code: $code}' |
    curl -sf -X POST "$URL/compile" -H 'content-type: application/json' -d @-)
  if [ "$(jq -r .ok <<<"$resp")" != "true" ]; then
    echo "FAILED $(basename "$ino")" >&2
    jq -r .log <<<"$resp" >&2
    exit 1
  fi
  jq -r .hex <<<"$resp" >"$out"
  echo "built $(basename "$out")"
done

# Franzininho (ATtiny85) fixtures need ATTinyCore's board name.
for ino in "$DIR"/attiny85/*.ino; do
  [ -e "$ino" ] || continue
  resp=$(jq -n --rawfile code "$ino" --arg board "ATTinyCore:avr:attinyx5:chip=85,clock=16pll" \
    '{code: $code, board: $board}' |
    curl -sf -X POST "$URL/compile" -H 'content-type: application/json' -d @-)
  if [ "$(jq -r .ok <<<"$resp")" != "true" ]; then
    echo "FAILED $ino" >&2
    jq -r .log <<<"$resp" >&2
    exit 1
  fi
  jq -r .hex <<<"$resp" >"${ino%.ino}.hex"
  echo "built attiny85/$(basename "${ino%.ino}.hex")"
done
