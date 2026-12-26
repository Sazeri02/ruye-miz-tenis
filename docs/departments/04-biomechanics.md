# 04 · Player biomechanics

## Integration

Include `biomech/locomotion.hpp`. Store one `tt::biomech::Motion` per player with
the engine's rollback state. Initialize with `{}` on reset and place the
player root on the correct side. At each 240 Hz tick, after resolving intent
and before solving the paddle, call

```cpp
tt::biomech::step(motion[side], snapshot.players[side], side, input, opponentHit);
```

Use world X/Z, near side 0. Supply an opponent impact pulse for the split
step. For a root target replace input with
`tt::biomech::track(player, side, target, input)` every tick. Query
`tt::biomech::reach(motion, player, side, requested)` for a paddle centre
limit, separately from collision detection. The envelope is an approximation
including arm, torso and blade. It provides no guarantee of a legal contact.
Only the world root in PlayerState changes. Keep gait, velocity, load, balance
and compression available for pose consumers. Snapshot v1 has no pose fields.

## Validation

Run `WASM=1 native/biomech/tests/run.sh` from the repository root with
Emscripten 4.0.10, Node and a C++17 compiler. Omit WASM for native only.
Distances, limits and timings below are simulation results or tuning choices.
Source footage could not be decoded, so these are uncalibrated against players.

### 1 · Root and reach

Baseline 103eb86 has a position but no locomotion. Added an acceleration-limited
controller with an asymmetric speed envelope, balance and load response, split,
shuffle, crossover and brake states, and a reach query. GCC 14.2 and Emscripten
agree on a 1 m lateral sprint in 107 ticks (446 ms), followed by a stop in 73
ticks (304 ms) at 1.638188 m from the start. The mirrored targets settle within
1 µm. Split cue lasts 36 ticks. CMake native smoke and npm run release pass.
Chromium opened the built page, returned 240 Hz from the production bridge,
and ran the same fixture separately via WebAssembly. The seed page displays a
version string and the bridge exports only the clock, so gameplay integration
still requires engine orchestration. Next, stress simultaneous braking and
steering near court limits.

### 2 · Steering at court limits

In 240,000 deterministic ticks with alternating two-axis intent, 3c35b68
exceeded 14 m/s² on 1,800 ticks and peaked at 16.444693 m/s². Project the
desired velocity into the stopping envelope, reserve the braking component
and solve for remaining steering authority inside the acceleration circle.
GCC, Node WASM and Chromium WASM all recorded a 14.000000 m/s² peak and
no violations. The 107/73 tick sprint and stop are unchanged. Native and
release builds pass. Next, reduce target overshoot after a change in direction
and measure settling time.
