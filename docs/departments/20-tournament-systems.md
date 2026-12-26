# Tournament systems

## Public integration

Import from `src/tournament`. Pass a fictional `circuit` event plus UTC start (milliseconds), slot and rest durations in minutes, and an entrant list to `new Tournament(spec, field)`. Use a distinct event ID for each edition. The field can come from the last event's final `rankings`. Points seed the draw descending, with ID as the stable tie break. Round losers share a place. A champion receives the advertised points, a finalist half and a semifinalist a quarter, continuing by halves rounded down. Points settle once the final is complete.

Render `matches` for the whole tree and use `next` for the current playable wave. Start a fresh engine match with the event's best-of setting. Call `createModule(ctx).bind(draw, matchId, nearIndex, onRecorded, order)` on the module instance registered for events. Pass 1 when native player 0 is the second entrant. Keep this index stable after ends change. Direct binding and `beginAppearance` both default to `'competitor'` for match::publish and engine 5343ce6. Pass `'court'` only for physical-end score feeds such as cb1ad35. Forward native game and match events in order with their post-tick snapshots. Inspect module.error for a rejected stream before rebinding. The callback can persist `draw.save()` and refresh the bracket. On abandonment call `cancel()` and restart that encounter. Unbound exhibition events do nothing.

A separate engine can call `draw.record({matchId, games})` with terminal game scores in bracket order. A bye occupies no table and counts as no win. Save between matches with `draw.save()` and restore with `Tournament.load(json)`. This validates and replays results, including the original draw and schedule. It does not resume an engine rally.

## Evidence

1. Baseline 103eb86. Added the seeded elimination draw, match calendar, scoring adapter, settlement and versioned replay. `npm run build` passed. `npm test` passed four tests, including 127 field sizes from 2 to 128, n−1 decisions per field, no repeated table/time pair, reversed native sides and a six-player restart. The app baseline displays a toolchain label. Full browser navigation and a live native scoring feed remain unverified. Next, provide a player-focused path that advances external matches and resumes the circuit across reloads.
2. At b8ec94c a 128-player, two-table draw labelled 64 matches ready when only two could be played. Separate pending opponents, scheduled times and playable rows. Reuse unaffected frozen rows and forward winners directly. The same test now reports 2 ready and 2 playable. On Node 24.22.3, best of seven with four straight games per match, one warmup then 40 completed draws, median save plus reload fell from 9.33 to 1.70 ms and p95 from 11.65 to 2.23 ms. These are local measurements. Build and five tests passed. Next, advance between human appearances via an injected results provider.
3. On 13753c6 the first seed in a six-player event had no playable match until both quarterfinals were handled manually. Call `advanceToPlayer(draw, id, runOtherTable, { signal, onRecorded })` with a host runner returning game score pairs in bracket order. The returned play step exposes the match, human index and opponent. A finished step returns the player's settled standing and event champion. Use `playerStep` for a non-mutating preview. All 77 entrant paths across seven field sizes reached the title without delegating any human results. Abortion and resolver failure left the last checkpoint intact. Eight tests and build passed. Next, persist progression across events and validate the ranking handoff.
4. At 5b2c594 a completed draw could seed another manually, but could not restore a season. `new Tour(playerId, field, startsAt)` schedules three weekly events. `tour.current` is the active draw, `tour.nextEvent()` reseeds only after a final and `Tour.load(tour.save())` replays every score. Call `tourSlot(storage).read()` before writing with the same slot instance. This detects prior changes but does not lock concurrent browser tabs. Ten tests and build passed. All 30 decisions in an 11-entrant tour survived individual reloads with identical draw and rankings. Truncated histories failed, quota errors and stale writes preserved the prior save. Next, check scoring against match rules and reject inconsistent native event streams.
5. At c437ceb point counting ignored authoritative snapshots and could throw in the shared event loop. Use post-tick game snapshots, cross-check wins, side and phase, and leave invalid matches uncommitted. All 11 tests and build passed. Compiled department 08 at f63d457 separately against the baseline contract. Its 70 published events produced one reversed-side decision with scores 10–12, 12–10, 10–12. Missing, inconsistent and stale snapshots left the draw unchanged. Next, exercise the entire player route and browser persistence through a host fixture.

6. The app discovers modules but keeps their event hooks in a private list. At b127766 a UI could accidentally bind a different observer. The registered instance is now shared by context and released on disposal. A host reset error releases the binding for retry. Build and 13 tests passed. In isolated Chromium 156 on the Vite root, running the host fixture once per page load completed 21 results across three events and nine reloads. The final reload retained all 1,751 points with zero page errors. The fixture supplies scripted match results. Next, verify accessibility of the progression and calendar data for the UI.
7. At 85ab058 the largest circuit scheduled 210 of 381 starts or finishes outside a ten-hour daily session. The circuit now fits each wave inside a ten-hour UTC window and preserves minimum rest across overnight breaks. Standalone events may set `dailyMinutes` or leave it unset for continuous play. The three 128-player draws finished in three, three and six days with zero violations and zero table collisions. Build, 15 tests and Chromium reloads passed. The browser fixture now uses a dedicated test storage key. Next, expose upcoming opponents and time slots for entrants awaiting results.
8. On 7a4d350 a player awaiting a bye or another table could only see the immediate wave or decode the entire bracket. `playerRoute(draw, playerId)` now returns dates, potential opponents, feeder IDs, player-first scores and conditional rounds. A loss ends the route. Checked 406 opening paths across eight sizes. Each contained exactly one guaranteed fixture and every other entrant exactly once. Build, 17 tests and Chromium reloads passed. Next, profile the cost of repeated saves and restores for the largest circuit.
9. At c13d7ce every recorded result rescanned and copied the draw even during replay. Index the current wave, scan each scheduled position once and materialize frozen rankings and match views on demand. On Chromium 156, 40 timed reloads after three warmups, all 381 decisions in a 35,663-byte save remained identical. Median reload fell from 4.9 to 1.2 ms and p95 from 8.9 to 2.2 ms. Build, 18 tests, browser progression and native interop against department 08 fe59ce4 passed. Next, protect concurrent UI operations during asynchronous host resets and external result delivery.
10. At 5f5535c a hung host worker blocked all retries and a rejected asynchronous reset could leave an observer bound. Race host requests against cancellation, ignore scoring during preparation and release only the cancelled observer. Build, 20 tests, Chromium reloads and native interop passed. An older failed reset and a late external result could not corrupt a replacement operation. Next, check long-running play against the latest combined architecture and match adapters.
11. At 51eaaae the integrated browser rejected a complete match. Native diagnostics showed the final packet as 2–3 by court end and the rules as 3–2 by competitor. Added explicit score order and a WASM browser fixture. The same 48,460 ticks now produce a single 3–2 decision for player one, retained on reload. Local build and 21 tests passed. Isolated combined release, 26 tests and desktop/mobile WebGL entry passed using architecture f2385f6, engine cb1ad35, ball 77eb7a8, paddle e0a4351, movement 08eaa65, AI 8eb5591 and rules c0eea4b. Next, support fixed-length circuits on hosts exposing only best of five.
12. Engine 5343ce6 now keeps stable competitors, but the reset ABI still has a fixed match length. Default both adapters to stable order and allow a saved fixed-length calendar. Passed 22 standalone tests, 28 combined tests, release, desktop/mobile entry and a three-event WASM circuit through the real app loop. All three engine winners matched restored champions across 79,909 ticks and nine games. Local input only served. Combined architecture cd4afab, engine 5343ce6, ball 97777b0, paddle 4f35e7e, movement 32a6839, AI b71a4e4 and rules de30e69. Next, run a larger field with genuine native background matches and repeated checkpoints.
13. The host had to supply its own entire background match routine. Added `nativeTable` to run AI on both ends with a dedicated engine, deterministic fixture seed, cancellation, bounded ticks and browser scheduling. Two six-player runs reached the same semifinal opponent after 264,926 total AI ticks. Four checkpoints reloaded identically. Build, 24 standalone tests, 30 combined tests and the three-event WASM circuit passed using cycle 12 peers and the AI TypeScript adapter. Next, isolate background play from software-rendered frames with a worker.
14. Background matches shared the browser render thread. Added a reusable Web Worker with isolated native state, cancellation, capability checks and disposal. At 480×270 in software-rendered Chromium, a two-match sample completed in 649 ms in the worker versus 1,926 ms on the cooperative inline path. The saves matched byte for byte and a forced abort/retry reproduced the same result. This is a single local timing sample. Build, 26 standalone tests, 32 combined tests and responsive entry passed. Next, verify the bundled worker on a production preview against the same save.
15. The development browser path did not verify Vite's bundled worker. Extended `wasm-stream.mjs` to open the production root, start the hashed worker and compare each returned game with the inline native run. Both production fixtures matched. Architecture 09a1d75 and engine 6c8228f replaced their cycle 12 versions. Release, 26 standalone tests and 32 combined tests passed. Next, verify full 8-player progression with a loss followed by worker settlement through all remaining rounds.

## Host sequence

The architecture loader calls `createModule(ctx)` once. From a later UI action, use the same context with `beginAppearance`. Bind only one mode per native match. Await the reset before starting the native scoring stream. Pass the supplied abort signal to the host, which must discard any late reset.

```ts
const step = await advanceToPlayer(tour.current, tour.playerId, runOtherTable, {
  signal, onRecorded: persist,
})
if (step.kind === 'play') {
  await beginAppearance(ctx, tour, ({ names, ids, bestOf }, signal) => {
    return resetNativeMatch({ names, ids, bestOf, signal })
  }, persist)
} else {
  showResults(step.player, step.champion)
}
```

Call `tournamentModule(ctx)?.cancel()` before abandoning an encounter. On a fresh test origin only, run `(await import('/tests/tournament/host.ts')).runCheckpoint(localStorage)` in a Vite development page to exercise one scripted appearance. Reload and repeat for nine total appearances. Use an isolated profile because this fixture writes tournament data.

## Optional native interop check

With department 08 integrated, run from the repository root.

```sh
mkdir -p build
g++ -std=c++17 -Wall -Wextra -Werror -pedantic -Inative tests/tournament/native-stream.cpp native/match/src/studio.cpp -o build/native-stream
build/native-stream | node tests/tournament/native-stream.mjs
```

The fixture uses legal game progression with alternating net-touch faults. It tests the native rule publisher through the TypeScript module. It does not run the physics engine.

## Optional WASM check

With architecture, engine, ball, paddle, biomechanics, AI and match present, run `npm run release`, `npm run test:entry`, then `node tests/tournament/wasm-stream.mjs`. This launches an isolated Chromium page, loads a second engine instance through the app's actual loader and forwards the post-tick packets to the tournament module. The input only serves when ready. Checkpoints after the three finals must replay the native winner each time.

Engine 5343ce6 represents players by stable ID and accepts only a seed at reset. Use `new Tour(playerId, field, startsAt, 5)` to match its fixed best-of-five setting. Omit the final argument on hosts able to select the calendar's best-of-three, five and seven formats. The save retains the chosen format.

## Other tables

Use `nativeTable({ reset, command, step })` as the resolver for `advanceToPlayer`. Use a separate engine instance for `reset` and `step`. Bind the AI department's native opponent to side 0 for `command` while the engine handles side 1. See `tests/tournament/wasm-stream.mjs` for an integrated example. The resolver yields between simulation slices. Reject unsupported match lengths at reset. Aborted, stalled or over-budget jobs leave the last checkpoint unchanged. The default tick budget is one simulated hour at 240 Hz.

For integrated browser builds, use `const background = createWorkerTable()` with `background.run` as the resolver. The worker loads the same-origin studio WASM and uses the architecture decoder and AI module. It requires a full v1 engine and fixed best of five. A cancelled job terminates its worker. The next call starts a clean instance. Call `background.dispose()` on mode exit.
