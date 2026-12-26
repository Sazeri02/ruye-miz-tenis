#!/usr/bin/env bash
# Run from a candidate root. Probe each public header independently.
set -euo pipefail
shopt -s nullglob
compiler=${CXX:-c++}
flags=(-std=c++17 -ffp-contract=off -I native)
fail=0
headers=(native/*/*.hpp)
for file in "${headers[@]}"; do
  if ! printf '#include "%s"\n' "${file#native/}" | "$compiler" "${flags[@]}" -x c++ -fsyntax-only -; then
    printf 'FAIL %s\n' "$file" >&2
    fail=1
  fi
done
printf 'Probed %d headers\n' "${#headers[@]}"
cmake -S . -B build/qa-native
cmake --build build/qa-native --parallel 2
build/qa-native/studio
exit "$fail"
