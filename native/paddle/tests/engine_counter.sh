#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."
mkdir -p build/paddle
flags=(-std=c++17 -O2 -ffp-contract=off -Wall -Wextra -Werror -Inative native/*/src/*.cpp native/paddle/tests/engine_counter.cpp)
"${CXX:-c++}" "${flags[@]}" -o build/paddle/counter-tick
build/paddle/counter-tick
em++ "${flags[@]}" -o build/paddle/counter-tick.cjs
node build/paddle/counter-tick.cjs
