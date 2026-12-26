#!/bin/sh
set -eu
cd "$(dirname "$0")/../../.."
mkdir -p build/biomech
set -- -std=c++17 -O2 -Wall -Wextra -Werror -pedantic -ffp-contract=off -Inative \
  native/biomech/src/locomotion.cpp native/biomech/tests/locomotion.cpp
"${CXX:-c++}" "$@" -o build/biomech/test
build/biomech/test
if [ "${WASM:-0}" = 1 ]; then
  em++ "$@" -o build/biomech/test.mjs
  node --input-type=module -e "import test from './build/biomech/test.mjs'; await test()"
fi
if [ "${RELEASE:-0}" = 1 ]; then
  "${CXX:-c++}" -std=c++17 -O2 -ffp-contract=off -Inative \
    native/biomech/src/locomotion.cpp native/biomech/tests/trace.cpp -o build/biomech/trace
  node native/biomech/tests/release.mjs
fi
if [ "${ENGINE:-0}" = 1 ]; then
  "${CXX:-c++}" -std=c++20 -O2 -ffp-contract=off -Inative \
    native/*/src/*.cpp native/biomech/tests/checkpoint.cpp -o build/biomech/checkpoint
  build/biomech/checkpoint
fi
