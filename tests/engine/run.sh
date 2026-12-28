#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../.."
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
flags=(-Inative -std=c++20 -O2 -ffp-contract=off -Wall -Wextra -Werror)

suite() {
  local compiler=$1 suffix=$2 src test
  local -a objects=() inputs=()
  for src in native/*/src/*.cpp; do
    local obj="$out/${src//\//_}$suffix.o"
    "$compiler" "${flags[@]}" -c "$src" -o "$obj"
    objects+=("$obj")
  done
  for test in clock history simulation contacts rally return_aim return_buffer series replay grip service cut low clearance short slice analog trapped pressure; do
    inputs=("tests/engine/$test.cpp")
    if [[ $test != clock && $test != history ]]; then
      inputs+=("${objects[@]}")
    fi
    "$compiler" "${flags[@]}" "${inputs[@]}" -o "$out/$test$suffix"
    if [[ -z $suffix ]]; then "$out/$test"; else node "$out/$test$suffix"; fi
  done
}
suite "${CXX:-c++}" ""
if [[ ${1:-} != --native ]]; then suite em++ .cjs; fi
