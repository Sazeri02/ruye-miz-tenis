# Department 21 · Career

## Integration with contracts v1

Import `createModule` from `src/career`. It automatically reads browser storage at construction and stays inactive during exhibitions. Supply a second argument implementing `getItem` and `setItem` for a custom store. Inspect `status` for recovery, conflicts or unavailable storage.

1. Call `start({ name, hand: 'left', style: 'attack' })` only for a new player. Resume via `state` otherwise. UI can read `calendar[state.week - 1]`, `state.results`, `state.achievements`, `state.rank` and `rankingPoints(state)`.
2. Call `train('spin')` and `train('rest')` or choose other drills from `trainingCost`. Two preparation slots precede each stop. Energy below 75 reduces effective skills. Permanent skills cap at 99.
3. Preview `nextMatch(state)`. Call `beginMatch()` to activate the fixture and reset the engine for a best of five with the human on side 0. The fixture supplies ID, opponent, round, difficulty (1–99), event, player and adjusted attributes. Pass a fresh per-tick command to the career input hook after controls. It limits reach, aim, power and spin only for active fixtures.
4. Forward post-step events to `event`. A terminal match event with the winning side and matching final games advances exactly one fixture. Call `leaveMatch()` to abandon without recording a result. Use the same fixture ID and player-first games when adapting another competition through `advance(save, { id, games })`. Use one result path per match. Native scoring and tournament bracket ownership stay external.

Eight fictional events award 0%, 25%, 60% or 100% of their listed points for a quarterfinal loss, semifinal loss, final loss or title. The latest eight finishes determine rank, with one place gained per nine points from rank 100. Lifetime totals and best rank survive rollover. The latest 24 results feed the form view. All rules and coefficients here are provisional game balance.

Two local storage slots alternate. On load the longest valid action history wins. Invalid checksums and illegal transitions are rejected. Save conflicts preserve the existing history. Export via `exportCareer` and restore via `importCareer`. Local saves are offline data and provide no online integrity guarantee.

## Cycle 1 · Progression and storage

Baseline `103eb869d8fc86d2c5a7467fe76f40621295b475`. Node 24.22.3. `npm test` passed 6/6 including the public module lifecycle, single-counted match events, a 24-win season reaching 960 points and rank 1, stale writes and damaged-slot recovery. `npm run build` passed strict checking and Vite bundling. The baseline app still prints a toolchain banner. Actual native match, UI and tournament wiring are pending. Next step is a playable browser integration fixture and multi-season recovery checks.
