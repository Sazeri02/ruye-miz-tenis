#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."
mkdir -p build/paddle
flags=(-Wall -Wextra -Werror -std=c++17 -O2 -ffp-contract=off -Inative native/paddle/src/paddle.cpp)
suites=(contact continuous separation crossing translation rim rotation stability flight grazing recoil brush reference orientation angles tie handle band turning_grip overlap bounds normal torque counters rest brush_return turn_return tilted)
if [[ -f native/ball/flight.hpp ]]; then suites+=(ball_adapter pinch support_shifted support_release support_scaled support_passive support_lifetime support_boundary support_rim); fi
if [[ -f native/ball/solver.hpp ]]; then suites+=(strokes); fi
for suite in "${suites[@]}"; do
    source_file="native/paddle/tests/$suite.cpp"
    output="build/paddle/$suite"
    "${CXX:-c++}" "${flags[@]}" "$source_file" -o "$output"
    "$output"
    if command -v em++ >/dev/null; then
        em++ "${flags[@]}" "$source_file" -sENVIRONMENT=node -o "$output.mjs"
        node --input-type=module -e "import run from './$output.mjs'; await run()"
    fi
done
