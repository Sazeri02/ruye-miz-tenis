#!/usr/bin/env bash
# Run from a release root. Exercise the production opponents and the public
# WebAssembly bridge with identical input. Temporary binary is not published.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd)
out=$(mktemp -d)
trap 'rm -f "$out/pilot"; rmdir "$out"' EXIT
"${CXX:-c++}" -Inative -std=c++20 -O2 -ffp-contract=off -Wall -Wextra -Werror \
  "$here/pressure.cpp" native/*/src/*.cpp -o "$out/pilot"
if [[ $# -eq 0 ]]; then
  set -- 117:0 133:0 175:0 176:0 159:1 173:1 95:0 39:2
fi
node "$here/pressure.mjs" "$out/pilot" "$@"
