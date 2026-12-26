#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
flags=(-Inative -std=c++20 -O2 -ffp-contract=off -Wall -Wextra -Werror)
for test in clock history simulation; do
  "${CXX:-c++}" "${flags[@]}" native/engine/src/*.cpp "tests/engine/$test.cpp" -o "$out/$test"
  "$out/$test"
  if [[ ${1:-} != --native ]]; then
    em++ "${flags[@]}" native/engine/src/*.cpp "tests/engine/$test.cpp" -o "$out/$test.cjs"
    node "$out/$test.cjs"
  fi
done
