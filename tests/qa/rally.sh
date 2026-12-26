#!/usr/bin/env bash
set -euo pipefail
mkdir -p build/qa
args=(-std=c++17 -O2 -ffp-contract=off -Inative tests/qa/rally.cpp native/{paddle,match,ball}/src/*.cpp)
"${CXX:-c++}" "${args[@]}" -o build/qa/rally
build/qa/rally > build/qa/native.txt
cat build/qa/native.txt
if [[ ${1:-} == --wasm ]]; then
  em++ "${args[@]}" -o build/qa/rally.cjs
  node build/qa/rally.cjs > build/qa/wasm.txt
  diff -u build/qa/native.txt build/qa/wasm.txt
fi
