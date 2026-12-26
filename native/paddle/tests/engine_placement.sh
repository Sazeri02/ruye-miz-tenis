#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."
mkdir -p build/paddle
flags=(-std=c++17 -O2 -ffp-contract=off -Wall -Wextra -Werror -Inative native/*/src/*.cpp native/paddle/tests/engine_placement.cpp)
"${CXX:-c++}" "${flags[@]}" -o build/paddle/placement
build/paddle/placement "$@" > build/paddle/native-placement.log
em++ "${flags[@]}" -o build/paddle/placement.cjs
node build/paddle/placement.cjs "$@" > build/paddle/wasm-placement.log
node native/paddle/tests/placement.mjs
