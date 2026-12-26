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
