#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
mkdir -p build/ai
dep=${DEPS:-native}
run_case() {
    local name=$1
    shift
    local args=(-std=c++17 -O2 -ffp-contract=off -Wall -Wextra -Werror -Inative -I"$dep"
                native/ai/src/opponent.cpp "tests/ai/$name.cpp" "$@")
    "${CXX:-c++}" "${args[@]}" -o "build/ai/$name"
    "build/ai/$name" | tee "build/ai/$name.log"
    if [[ ${WASM:-0} == 1 ]]; then
        em++ "${args[@]}" -o "build/ai/$name.mjs"
        node --input-type=module -e "await (await import('./build/ai/$name.mjs')).default()" > "build/ai/$name.wasm.log"
        diff -u "build/ai/$name.log" "build/ai/$name.wasm.log"
    fi
}
for fixture in rallies bounce timing service dropouts patterns symmetry tactics anticipation; do run_case "$fixture"; done
if [[ ${INTEGRATION:-0} == 1 ]]; then
    run_case cadence "$dep/biomech/src/locomotion.cpp"
    run_case wide "$dep/biomech/src/locomotion.cpp"
    run_case footwork "$dep/biomech/src/locomotion.cpp"
    run_case recovery "$dep/biomech/src/locomotion.cpp"
    run_case games "$dep/biomech/src/locomotion.cpp" "$dep/ball/src/ball.cpp"
fi
if [[ ${ENGINE:-0} == 1 ]]; then
    for fixture in engine placement receive angles grid clearance third_ball counters matches; do
        run_case "$fixture" "$dep"/{engine,biomech,ball,paddle,match}/src/*.cpp
    done
fi
if [[ ${WASM:-0} == 1 ]]; then
    npm run release
    node tests/ai/smoke.mjs
fi
