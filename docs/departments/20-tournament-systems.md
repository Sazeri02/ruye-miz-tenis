# Tournament systems

## Public integration

Import from `src/tournament`. Pass a fictional `circuit` event plus UTC start (milliseconds), slot and rest durations in minutes, and an entrant list to `new Tournament(spec, field)`. Use a distinct event ID for each edition. The field can come from the last event's final `rankings`. Points seed the draw descending, with ID as the stable tie break. Round losers share a place. A champion receives the advertised points, a finalist half and a semifinalist a quarter, continuing by halves rounded down. Points settle once the final is complete.

Render `matches` for the whole tree and use `next` for the current playable wave. Start a fresh engine match with the event's best-of setting. Call `createModule(ctx).bind(draw, matchId, nearIndex, onRecorded)` on the module instance registered for events. Pass 1 when the second entrant is on the near side. Forward every native point, game and match event once in order. The callback can persist `draw.save()` and refresh the bracket. On abandonment call `cancel()` and restart that encounter. Unbound exhibition events do nothing.

A separate engine can call `draw.record({matchId, games})` with terminal game scores in bracket order. A bye occupies no table and counts as no win. Save between matches with `draw.save()` and restore with `Tournament.load(json)`. This validates and replays results, including the original draw and schedule. It does not resume an engine rally.

## Evidence

1. Baseline 103eb86. Added the seeded elimination draw, match calendar, scoring adapter, settlement and versioned replay. `npm run build` passed. `npm test` passed four tests, including 127 field sizes from 2 to 128, n−1 decisions per field, no repeated table/time pair, reversed native sides and a six-player restart. The app baseline displays a toolchain label. Full browser navigation and a live native scoring feed remain unverified. Next, provide a player-focused path that advances external matches and resumes the circuit across reloads.
