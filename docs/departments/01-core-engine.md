# 01 · Core engine

## Cycle 1 — timekeeping

A rounded nanosecond step drifts at 240 Hz. Clock uses exact rational accumulation,
preserves fractional progress across pauses, and limits work per frame. Callers
get explicit dropped time in whole steps. Tick IDs remain consecutive.

GCC 14.2 and Emscripten 4.0.23 under Node 24 both passed tests/engine/clock.cpp.
Ten render cadences from 24 to 360 Hz each produced exactly 144,000 ticks over
600 simulated seconds at 240 Hz. A one-second stall with a 16-step cap reported
224 dropped steps. Pause, invalid restore, rejected callbacks and uint64 limits
also passed. The checkout had only README.md at kickoff. Next, bind versioned
state and tick input to the architecture contract and verify the app path.

## Cycle 2 — contracts and replay

Synced the architecture baseline 103eb86. Implemented tt::engine::reset and
step, typed system ordering, validated transactional snapshots and events,
shortest-arc rotation sampling, pause-aware checkpoint restore and a bounded
tick history. Seed parity chooses the initial end pending a rules adapter.
The default step advances time only until gameplay systems are connected.
Composition uses Simulation(seed, Systems{intent, pose, contact, rules}).
Adapters operate only on candidate state. Commands are sanitized once per
tick. Publish callbacks consume events synchronously and must not reenter
the simulation. Save between frames for a complete checkpoint.

Run `bash tests/engine/run.sh` with emsdk active or add `--native` for host
only. GCC 14.2 and Emscripten 4.0.10 passed 10,000 history writes, invalid
event and state rollback, interpolation, and a 240-command replay at 120 Hz
after capture at 60 Hz. The replay ended at tick 480 with 25 fixture events.
The C++20 tests also build against the C++17 baseline. CMake native and
`npm run release` passed. Node loaded dist/wasm/studio.mjs and returned 240
from _tt_hz. The baseline page only displays toolchain information. Next,
expose validated WASM state access and test the actual release artifact.
