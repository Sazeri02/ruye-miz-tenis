# Tournament systems

## Public integration

Import from `src/tournament`. Pass a fictional `circuit` event plus UTC start (milliseconds), slot and rest durations in minutes, and an entrant list to `new Tournament(spec, field)`. Use a distinct event ID for each edition. The field can come from the last event's final `rankings`. Points seed the draw descending, with ID as the stable tie break. Round losers share a place. A champion receives the advertised points, a finalist half and a semifinalist a quarter, continuing by halves rounded down. Points settle once the final is complete.

Render `matches` for the whole tree and use `next` for the current playable wave. Start a fresh engine match with the event's best-of setting. Call `createModule(ctx).bind(draw, matchId, nearIndex, onRecorded)` on the module instance registered for events. Pass 1 when native player 0 is the second entrant. Keep this index stable after ends change. Forward native game and match events in order with their post-tick snapshots. Inspect module.error for a rejected stream before rebinding. The callback can persist `draw.save()` and refresh the bracket. On abandonment call `cancel()` and restart that encounter. Unbound exhibition events do nothing.

A separate engine can call `draw.record({matchId, games})` with terminal game scores in bracket order. A bye occupies no table and counts as no win. Save between matches with `draw.save()` and restore with `Tournament.load(json)`. This validates and replays results, including the original draw and schedule. It does not resume an engine rally.

## Evidence

1. Baseline 103eb86. Added the seeded elimination draw, match calendar, scoring adapter, settlement and versioned replay. `npm run build` passed. `npm test` passed four tests, including 127 field sizes from 2 to 128, n−1 decisions per field, no repeated table/time pair, reversed native sides and a six-player restart. The app baseline displays a toolchain label. Full browser navigation and a live native scoring feed remain unverified. Next, provide a player-focused path that advances external matches and resumes the circuit across reloads.
2. At b8ec94c a 128-player, two-table draw labelled 64 matches ready when only two could be played. Separate pending opponents, scheduled times and playable rows. Reuse unaffected frozen rows and forward winners directly. The same test now reports 2 ready and 2 playable. On Node 24.22.3, best of seven with four straight games per match, one warmup then 40 completed draws, median save plus reload fell from 9.33 to 1.70 ms and p95 from 11.65 to 2.23 ms. These are local measurements. Build and five tests passed. Next, advance between human appearances via an injected results provider.
3. On 13753c6 the first seed in a six-player event had no playable match until both quarterfinals were handled manually. Call `advanceToPlayer(draw, id, runOtherTable, { signal, onRecorded })` with a host runner returning game score pairs in bracket order. The returned play step exposes the match, human index and opponent. A finished step returns the player's settled standing and event champion. Use `playerStep` for a non-mutating preview. All 77 entrant paths across seven field sizes reached the title without delegating any human results. Abortion and resolver failure left the last checkpoint intact. Eight tests and build passed. Next, persist progression across events and validate the ranking handoff.
4. At 5b2c594 a completed draw could seed another manually, but could not restore a season. `new Tour(playerId, field, startsAt)` schedules three weekly events. `tour.current` is the active draw, `tour.nextEvent()` reseeds only after a final and `Tour.load(tour.save())` replays every score. Call `tourSlot(storage).read()` before writing with the same slot instance. This detects prior changes but does not lock concurrent browser tabs. Ten tests and build passed. All 30 decisions in an 11-entrant tour survived individual reloads with identical draw and rankings. Truncated histories failed, quota errors and stale writes preserved the prior save. Next, check scoring against match rules and reject inconsistent native event streams.
5. At c437ceb point counting ignored authoritative snapshots and could throw in the shared event loop. Use post-tick game snapshots, cross-check wins, side and phase, and leave invalid matches uncommitted. All 11 tests and build passed. Compiled department 08 at f63d457 separately against the baseline contract. Its 70 published events produced one reversed-side decision with scores 10–12, 12–10, 10–12. Missing, inconsistent and stale snapshots left the draw unchanged. Next, exercise the entire player route and browser persistence through a host fixture.

## Optional native interop check

With department 08 integrated, run from the repository root.

```sh
mkdir -p build
g++ -std=c++17 -Wall -Wextra -Werror -pedantic -Inative tests/tournament/native-stream.cpp native/match/src/studio.cpp -o build/native-stream
build/native-stream | node tests/tournament/native-stream.mjs
```

The fixture uses legal game progression with alternating net-touch faults. It tests the native rule publisher through the TypeScript module. It does not run the physics engine.
