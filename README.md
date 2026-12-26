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

After both builds, `npm run test:parity` compares 6,400 native and WASM packets across six fixtures and checks repeatability after each reset. The original 2,400-tick seed-zero trace still runs first. Use `build/native/studio --trace [seed]` with decimal unsigned 32-bit seeds for an individual native trace. CI uses native Clang. GCC 14 also passes locally. A checkout lacking native/engine produces static fixture packets and no events.

## Tournament matches

With all five simulation components and the tournament module installed, pause the match with Escape or the pause control. Choose **Tournament**, inspect the draw and select **Start circuit**. After playing, open **Tournament** from the match result to see the official games and continue the draw. **Resume circuit** reopens the unfinished fixture at its first serve. Scores persist at completed fixture boundaries in local browser storage. An older pause menu offers **Start tournament** and **Resume tournament** directly.

- The optional native export `tt_engine_features()` advertises movement (1), CPU (2), ball (4), paddle (8) and match (16). The invitation requires all five. A partial build continues to support the ordinary match menu.
- The host registers the tournament observer before UI. When the UI exports `handlesTournament`, the host supplies `{ actions, competition }` and the UI owns the only session. The compatibility installer opens the session only on older UIs. Career mode has its own match lifecycle.
- `actions.restart(engineSeed?)` queues an unsigned 32-bit fixture seed for the next frame boundary. A restart within an active draw reuses its fixture seed. Leaving the fixture restores the original exhibition seed. `actions.setPaused(value)` never replays time spent in the menu.
- After `npm run release` on an integrated checkout, `npm run test:tournament` plays an unattended loss, settles the other tables and reloads the second fixture. The browser test accelerates the animation clock and dispatches Space on a serve cue. WASM decides every point. `node tests/integration/tournamentRecovery.mjs` checks worker and storage failure, retry, leave and resume. Both use a fresh profile. Set `CHROME` to the local Chromium executable and optionally `CAPTURE` to a screenshot path prefix outside the repository.

## Career matches

On a full release, visit `/?career` to create a player or resume the local journal.
Use **Plan sessions**, select training, then **Use plan** and **Play match**.
The simulation waits at tick zero during initial setup. Use **View court** at
the result, then **Continue career** and **Record** to check completed games.
If available, **Enter seeded draw** schedules the same player in a tournament
bracket. The menu's **Exhibition** link leaves the desk.

- The host binds the existing career module and installs one score overlay per appearance. The desk owns storage and match selection. The host queues a seeded engine reset at the next frame boundary. A career result cannot restart an exhibition.
- A desk exporting `attachCareerHost` supplies the match and seed directly. Older desks use the `careerchange` event and the fixture ID. The two launch paths are mutually exclusive. Opponent tier selection still depends on native engine support.
- `npm run test:career` uses a fresh browser profile. It checks setup, zero extra draws over 16 idle callbacks, rotation, pause, resume, a scored match and the record after a reload. Only the test display clock is accelerated during play. As with the tournament check, Space initiates serves and WASM decides the scores. Set `SEEDED=1` for a desk supporting seeded draws and `FROM_MENU=1` for a UI with a Career action.

## Pause and recovery checks

After a release build, run `npm run test:pause` to open the production preview,
pause with Escape, count GPU submissions over 64 callbacks, change only the
CSS height, and resume with a synthetic standard gamepad. The current tick
must remain fixed until resume. The test reports callback timings without
using machine-specific timing thresholds. Use `npm run test:recovery` to lose
the WebGL context, rotate, recover at the same tick, and resume drawing.

A paused match still services controls, audio, menus and session state.
The renderer completes its still samples before the host skips unchanged
scene work. Resize, context restoration and a new score overlay request
a fresh camera layout on the next available GPU frame.

After a lighting edit or to sample an unchanged paused court, dispatch
`canvas.dispatchEvent(new Event('studio:request-frame'))`. This retires the
previous still history and requests a frame on the next available GPU slot.
Multiple requests coalesce. It leaves the clock, score, and viewport unchanged.
Observe the next `data-presented` attribute write for submission, even if the
tick value has stayed the same.

## Integrated release review

After building the integrated release, run `npm run test:release`. This enables
the QA, animation and native audio checks alongside the ordinary Vitest suite.
It requires the host C++ compiler and a working Emscripten installation.
Forward specific paths for diagnosis, for example
`npm run test:release -- tests/characters/rally.test.ts tests/animation/sweep.test.ts`.
A filtered pass covers only the named suites.
