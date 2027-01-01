#!/bin/sh
# Checks, tests and builds the game in Docker. Result: web/game.wasm
set -e
export MSYS_NO_PATHCONV=1
cd "$(dirname "$0")"
docker build -q -t blood-runner-build . >/dev/null
tar -C game -cf - package.blood main.blood | docker run --rm -i blood-runner-build sh -c '
  mkdir runner && tar -C runner -xf - --no-same-owner && cd runner
  { blood check && blood test && blood build runner.root --release --target wasm32-unknown-unknown --emit cdylib -o game.wasm; } >&2
  cat game.wasm' > web/game.wasm.new
mv web/game.wasm.new web/game.wasm
ls -l web/game.wasm
