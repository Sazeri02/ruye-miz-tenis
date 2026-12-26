# ruye-miz-tenis

## Build

Use Node 22.18+, CMake 3.20+, and Emscripten SDK 4.0.10 activated in the shell.

```sh
npm ci
npm run release
npm run dev
```

Run `npm run wasm` after any C++ change. The dev server and production build use the generated `public/wasm/studio.mjs` and `studio.wasm`. The static alignment fixture is compiled only in checkouts without engine sources. The host loads available department modules automatically. A partial checkout can show the court and equipment without athletes or match simulation.

Run `npm test` for Vitest and `npm run build` for frontend checks and bundling. After release run `npm run test:entry` for both responsive Chromium sizes. Set CHROME to your executable if different from /usr/bin/chromium. Native smoke test via `cmake -S . -B build/native && cmake --build build/native && build/native/studio`.

## Engine boundary

One Emscripten module per match host. The C ABI exposes tt_hz(), tt_reset(seed) and tt_step(moveX, moveZ, aimX, aimZ, power, spin, swing, serve). Reset and step return a byte pointer into HEAPF64 valid until the next call. Never expose a view of native memory to a module. V1 packet offsets in doubles follow.

| Index | Data |
| --- | --- |
| 0–4 | Version, tick rate, tick, phase ordinal, server |
| 5–8 | Two point scores, two game scores |
| 9–17 | Ball position, velocity, spin as XYZ triples |
| 18–37 | Two players, each root XYZ, paddle XYZ, rotation XYZW |
| 38 | Number of events, 0–16 |
| 39 onward | Tick, kind ordinal, side, position XYZ, speed per event |

Enum order follows native/contracts/studio.hpp. Module order gives controls the first chance to mutate commands, then animation samples them. Animation creates its rig before the character module, so character skinning can bind during traversal. After all frame hooks, the rendering module's present() runs once if available. Only the host schedules frames.

## Contracts v1

See [TypeScript](src/contracts/index.ts) and [C++17](native/contracts/studio.hpp). Right-handed SI, floor origin under net centre, +X screen right from near end, +Y up, +Z toward player 0 (near), player 1 far. Table width X 1.525 m, length Z 2.74 m, top 0.76 m, net 0.1525 m above top, ball radius 0.02 m. Angular velocity in rad/s, quaternion xyzw, local paddle normal +Z. Positions are world centres except player root at feet. Fixed 240 ticks/s. Inputs move and aim axes in world X/Z and spin in [-1,1], power [0,1], swing and serve one-tick triggers.

Engine defines tt::engine::reset and step. Snapshot is post-tick, events in tick order, side is actor or winner, speed in m/s. Include "contracts/studio.hpp". Put compilable units directly in native/<department>/src/*.cpp, no main, includes relative to native/. Keep module-specific types in subnamespaces. Build independently of pending branches using adapters.

Frontend entry src/<department>/index.ts exports named createModule(ctx: StudioContext): StudioModule. The app owns the Three scene, camera, renderer, canvas, DOM root and single render loop. Optional hooks mutate input before each tick, consume each event once after step, frame with read-only snapshot, elapsed seconds and accumulator fraction, resize in CSS pixels and dispose resources. No import-time side effects. Test with Vitest in tests/<department>/*.test.ts or native fixtures outside src/.

## Ownership

- native/{engine,ball,paddle,biomech,ai,match} by corresponding teams. Opponent also owns src/ai.
- src/{animation,controls,render,lighting,arena,characters,materials,cloth,broadcast,vfx,audio,design,ui,tournament,career,perf} by corresponding teams. assets/{arena,characters,audio} by same owners, including attribution.
- docs/design and docs/reference by design and reference. tests/qa by QA, tests/perf by performance. Each team owns docs/departments/NN-*.md and its tests.
- Architecture owns shared build, contracts, src/app and integration. Coordinate shared changes before implementation. Keep assets redistributable and keep private references out of this public repository.

After both builds, `npm run test:parity` compares 2,400 native and WASM packets from identical inputs, then checks repeatability after a reset. CI uses native Clang. GCC 14 also passes locally. A checkout lacking native/engine produces static fixture packets and no events.
