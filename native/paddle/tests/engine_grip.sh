#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."
mkdir -p build/paddle
flags=(-std=c++17 -O2 -ffp-contract=off -Wall -Wextra -Werror -Inative native/*/src/*.cpp native/paddle/tests/engine_grip.cpp)
"${CXX:-c++}" "${flags[@]}" -o build/paddle/grip-tick
build/paddle/grip-tick
em++ "${flags[@]}" -o build/paddle/grip-tick.cjs
node build/paddle/grip-tick.cjs
