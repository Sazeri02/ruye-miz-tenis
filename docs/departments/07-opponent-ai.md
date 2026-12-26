# 07 · Tactical opponent

Use one `tt::ai::Opponent(seed, skill, side)` from `ai/opponent.hpp` per match player.
Call `step(snapshot)` once per fixed tick before physics and send the returned
`tt::InputCommand` to that side’s ordinary input handler. Reset on new matches,
preserve the object across points and copy it with rollback state. Difficulty
is a latency, perception, placement, movement and tactic preset. It never
changes ball physics. Only world positions, clock, phase, server and score
are observed. The forecasting frame uses +Z towards the receiver and Y above
the surface. The output uses world axes.

For hosts dispatching both input streams in TypeScript, bind the studio WASM
instance to `createModule(ctx).bind(wasm, seed, 'advanced', 1)` and call that
module’s `command(snapshot)`. This optional bridge supports one browser CPU per
WASM instance. Use a single dispatcher to avoid issuing duplicate commands.
The v1 frontend input hook is reserved for the human player. The v1 engine
step signature currently carries one command. Native engine integration needs
to supply the second internally or expose a second stream.

## Reproduction

```sh
g++ -std=c++17 -O2 -ffp-contract=off -Inative native/ai/src/*.cpp tests/ai/rallies.cpp -o build/rallies
build/rallies
npm run release
node tests/ai/smoke.mjs
```

### Cycle 1 · Observation and command path

The seed had no CPU. Added a delayed position history, flight estimator,
seeded planning, bounded movement, serve and swing edges, and a WASM input
adapter. On contracts 103eb86 with Emscripten 4.0.10 the release and actual
TS/WASM smoke passed. GCC exercised 1,200 synthetic feeds over three skills
and two sides. Every legal feed produced one swing and all 600 wide feeds
produced zero. Replacing unobservable velocity and spin left all commands
identical. These are command tests. Ball contact and the app match path
remain unverified until engine integration. Tuning values are provisional.
Next measure swing timing against varied independent trajectories.
