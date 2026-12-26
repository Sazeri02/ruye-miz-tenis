#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../../.."
mkdir -p build/paddle
flags=(-std=c++20 -O2 -ffp-contract=off -Wall -Wextra -Werror -Inative
       native/*/src/*.cpp native/paddle/tests/pressure.cpp)
"${CXX:-c++}" "${flags[@]}" -o build/paddle/pressure
em++ "${flags[@]}" -o build/paddle/pressure.cjs
build/paddle/pressure "$@" | tee build/paddle/pressure-native.log
node build/paddle/pressure.cjs "$@" | tee build/paddle/pressure-wasm.log
cmp build/paddle/pressure-{native,wasm}.log
