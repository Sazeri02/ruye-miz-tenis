#!/usr/bin/env bash
set -eu
cd "$(dirname "$0")/../../.."
mkdir -p build/paddle
flags=(-Wall -Wextra -Werror -std=c++17 -O2 -ffp-contract=off -Inative
       native/paddle/src/paddle.cpp native/paddle/tests/contact.cpp)
"${CXX:-c++}" "${flags[@]}" -o build/paddle/contact
build/paddle/contact
if command -v em++ >/dev/null; then
    em++ "${flags[@]}" -sENVIRONMENT=node -o build/paddle/contact.mjs
    node --input-type=module -e 'import run from "./build/paddle/contact.mjs"; await run()'
fi
