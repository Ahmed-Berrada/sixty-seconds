#!/usr/bin/env bash
# Builds the engine for the browser and copies it next to the page.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -z "${EMSDK:-}" ] && [ -f "$HOME/tools/emsdk/emsdk_env.sh" ]; then EMSDK_QUIET=1 source "$HOME/tools/emsdk/emsdk_env.sh"; fi
cmake --preset wasm >/dev/null
cmake --build --preset wasm
mkdir -p web/src/engine
cp build/wasm/engine.js build/wasm/engine.wasm web/src/engine/
