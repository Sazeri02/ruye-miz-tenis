#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."
out=build/paddle
mkdir -p "$out"
flags=(-std=c++17 -ffp-contract=off -O2 -Wall -Wextra -Werror -Inative
    native/paddle/src/paddle.cpp native/paddle/tests/replay.cpp)
"${CXX:-c++}" "${flags[@]}" -o "$out/replay"
em++ "${flags[@]}" -sENVIRONMENT=node -o "$out/replay.cjs"
"$out/replay" > "$out/native.txt"
node "$out/replay.cjs" > "$out/wasm.txt"
cmp "$out/native.txt" "$out/wasm.txt"
printf 'paddle replay matched bit-for-bit across 8192 native and Wasm queries\n'
