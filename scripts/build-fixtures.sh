#!/usr/bin/env bash
# Compiles packages/sim-core/test/fixtures/**/*.ino through the compiler service.
# Start the service first (docker compose up), then: scripts/build-fixtures.sh [URL] [DIR]
#   fixtures/*.ino       → .hex  (arduino:avr:uno)
#   fixtures/nano/*.ino  → .hex  (arduino:avr:nano)
#   fixtures/mega/*.ino  → .hex  (arduino:avr:mega)
#   fixtures/pico/*.ino  → .bin  (rp2040:rp2040:rpipico, raw flash image)
#   fixtures/attiny85/*.ino → .hex (ATTinyCore:avr:attinyx5:chip=85,clock=16pll, Franzininho)
#   fixtures/leonardo, micro, promini → .hex (arduino:avr:leonardo, micro, pro 16 MHz)
#   fixtures/picow, nanoconnect → .bin (rp2040:rp2040:rpipicow, arduino_nano_connect)
set -euo pipefail
URL="${1:-http://127.0.0.1:8010}"
DIR="$(cd "${2:-$(dirname "$0")/../packages/sim-core/test/fixtures}" && pwd)"

build() { # build <dir> <board>
  local ino out resp
  for ino in "$1"/*.ino; do
    [ -e "$ino" ] || continue
    resp=$(jq -n --rawfile code "$ino" --arg board "$2" '{code: $code, board: $board}' |
      curl -sf -X POST "$URL/compile" -H 'content-type: application/json' -d @-)
    if [ "$(jq -r .ok <<<"$resp")" != "true" ]; then
      echo "FAILED $ino" >&2
      jq -r .log <<<"$resp" >&2
      exit 1
    fi
    if [ "$(jq -r '.bin != null' <<<"$resp")" = "true" ]; then
      out="${ino%.ino}.bin"
      jq -r .bin <<<"$resp" | base64 --decode >"$out"
    else
      out="${ino%.ino}.hex"
      jq -r .hex <<<"$resp" >"$out"
    fi
    echo "built ${out#"$DIR"/}"
  done
}

build "$DIR" arduino:avr:uno
build "$DIR/nano" arduino:avr:nano
build "$DIR/mega" arduino:avr:mega
build "$DIR/pico" rp2040:rp2040:rpipico
build "$DIR/attiny85" "ATTinyCore:avr:attinyx5:chip=85,clock=16pll"
build "$DIR/leonardo" arduino:avr:leonardo
build "$DIR/micro" arduino:avr:micro
build "$DIR/promini" arduino:avr:pro:cpu=16MHzatmega328
build "$DIR/picow" rp2040:rp2040:rpipicow
build "$DIR/nanoconnect" rp2040:rp2040:arduino_nano_connect
