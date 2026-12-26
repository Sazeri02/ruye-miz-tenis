# Department 21 · Career

## Integration with contracts v1

Import `createModule` from `src/career`. It automatically reads browser storage at construction and stays inactive during exhibitions. Supply a second argument implementing `getItem` and `setItem` for a custom store. Inspect `status` for recovery, conflicts or unavailable storage.

1. Call `start({ name, hand: 'left', style: 'attack' })` only for a new player. Resume via `state` otherwise. UI can read `calendar[state.week - 1]`, `state.results`, `state.achievements`, `state.rank` and `rankingPoints(state)`.
2. Call `train('spin')` and `train('rest')` or choose other drills from `trainingCost`. Two preparation slots precede each stop. Energy below 75 reduces effective skills. Permanent skills cap at 99.
3. Preview `nextMatch(state)`. Call `beginMatch()` to activate the fixture and reset the engine for a best of five with the human on side 0. The fixture supplies ID, opponent, round, difficulty (1–99), event, player and adjusted attributes. Pass a fresh per-tick command to the career input hook after controls. It limits reach, aim, power and spin only for active fixtures.
4. Forward post-step events to `event`. A terminal match event with the winning side and matching final games advances exactly one fixture. Call `leaveMatch()` to abandon without recording a result. Use the same fixture ID and player-first games when adapting another competition through `advance(save, { id, games })`. Use one result path per match. Native scoring and tournament bracket ownership stay external.

Eight fictional events award 12.5%, 25%, 50% or 100% (rounded down) of their listed points for a quarterfinal loss, semifinal loss, final loss or title. The latest eight finishes determine rank, with one place gained per nine points from rank 100. Lifetime totals and best rank survive rollover. The latest 24 results feed the form view. All rules and coefficients here are provisional game balance.

Two local storage slots alternate. On load the longest valid action history wins. Invalid checksums and illegal transitions are rejected. Save conflicts preserve the existing history. Export via `exportCareer` and restore via `importCareer`. Local saves are offline data and provide no online integrity guarantee.

## Cycle 1 · Progression and storage

Baseline `103eb869d8fc86d2c5a7467fe76f40621295b475`. Node 24.22.3. `npm test` passed 6/6 including the public module lifecycle, single-counted match events, a 24-win season reaching 960 points and rank 1, stale writes and damaged-slot recovery. `npm run build` passed strict checking and Vite bundling. The baseline app still prints a toolchain banner. Actual native match, UI and tournament wiring are pending. Next step is a playable browser integration fixture and multi-season recovery checks.

## Cycle 2 · Seeded bracket interoperability

Cycle 1 commit `0a55ee2fd99efcd335e9c9967aa1fcddafd1a3f8`. The quarterfinal and final loser payouts differed from tournament standings. Aligned both with department 20 and added a callback path that preserves bracket opponent and side through reload. `npm test` passed 7/7 and `npm run build` passed. A local compatibility run against the actual Tournament class from `b8ec94c3bbb018ee2374eddbf9da3d52b663546a` played scripted match scores for 32 draws (four finishes × eight stops). All 32 player awards matched tournament standings and each reload reproduced the same career. Next, measure and reduce autosave latency after long careers.

For a full draw, call `drawSetup(state, startsAtUtcMs)`, then construct `new Tournament(event, field)` once per stop. Resolve other matches through the tournament system. When `drawFixture(state, draw)` returns a fixture, call `const b = career.beginDrawMatch(draw)` and `tournament.bind(draw, b.matchId, b.nearIndex, b.onRecorded)`. A draw-bound career ignores raw terminal events. Use the bracket checkpoint described in cycle 12. Persist other-table results separately if needed. On abandonment call both `tournament.cancel()` and `career.leaveMatch()`.

## Cycle 3 · Long-career saves

Cycle 2 commit `f1c789d7b8c558f05f843d978b783142c46955fd`. Autosave replayed both slots plus the proposed history every action. The live module now replays once on opening, checks both exact slot values before each write, and verifies the replacement. In Node 24 with an in-memory store, 1,000 previous actions, 20 warmups, then 100 measured training/terminal event calls, median latency fell from 3.37 to 0.22 ms and p95 from 9.71 to 2.79 ms. This measures the reducer and serialization, excluding browser disk I/O. Local storage is still synchronous and cross-tab checks are optimistic. `npm test` passed 10/10 including a full reload after 1,120 actions and recovery from a transient quota failure. `npm run build` passed. Next, allow users to rescue an offline session and recover from two damaged slots, and test browser storage through Vite.

## Cycle 4 · Portable browser recovery

Cycle 3 commit `10e0c635b2de2f71b3e9c979be10f21b5c7d67b6`. A Chromium test reached a dead end after both slots were damaged. `career.backup()` now exports even an offline session, and `career.recover(encoded)` restores only into an empty or damaged slot after replay validation and conflict checking. A damaged sibling is replaced on the next action. Already occupied careers stay intact.

`npm test` passed 12/12 and `npm run build` passed. With Playwright available, run `npm run dev` then `node tests/career/browser.cjs` (optional VITE_PORT and CHROMIUM_PATH). In an isolated Chromium context the script loaded the Vite entry, imported the career module, sent a scripted 3–2 result, damaged both test slots, restored the backup, and verified the full state after three reloads. No actual match was simulated by the baseline banner. Next, expose preparation tradeoffs and persistent season records to the UI.

## Cycle 5 · Planning and season history

Cycle 4 commit `cc4b8b842cdaafaff82f391e3481121dd7a6acea`. The form window discarded a season after 24 subsequent matches and provided no way to compare fatigue before training. `state.seasons` now archives all eight finishes, rank, points, match and game records per season. `trainingPlans(state)` previews legal sequences and both permanent and effective attributes. `rankingForecast(state)` lists reachable finishes, payouts and expiring points. Both are read-only projections.

`npm test` passed 15/15 including all 25 opening training orders and 96 finish forecasts across three seasons. Build, Chromium recovery and all 32 compatibility draws against department 20 commit `b1277661dcaf16102875b9245dc416e09c7e6dc1` passed. Next, test the actual native scoring stream end to end. The shared app still needs career navigation and fixture launch wiring.

## Cycle 6 · Native scorecards

Cycle 5 commit `c4468287d58f741a70cc539be29797e1751345a2`. Results previously kept only a game tally. Forward the full game and match stream to retain each final game score in `result.card`. The module verifies deuce, tally, ordering and winner consistency. Inspect `career.scoringError` after a rejected card and restart that fixture. Older terminal-only saves remain readable.

With match rules `fe59ce4455ac6aa5514bb37c44c955497d9f0373`, scripted contacts in the native harness produced 109 points, five game events and one match event. Five end changes and a deciding 14–12 produced the expected 3–2 result. The Chromium recovery script restored the entire card. A separate Node run routed the same 115 events through Tournament and Career together with player 0 as bracket entrant 1, recording the same five scores exactly once. `npm test` passed 18/18 and `npm run build` passed. These are native umpire events from an offline executable. The WASM loop still requires integrated verification.

Once department 08 is present, compile and run the harness from the repo root with the Vite server running and Playwright available.

```sh
mkdir -p build/career
c++ -std=c++17 -I native tests/career/native-stream.cpp native/match/src/studio.cpp -o build/career/score
build/career/score > build/career/events.jsonl
CAREER_STREAM=build/career/events.jsonl node tests/career/browser.cjs
```

Next, check the actual app and controls loading path and address any integration mismatch.

## Cycle 7 · Host-to-UI activation

Cycle 6 commit `581d5082af83ae7ae172a1294a559775c72de8f9`. The host constructed the module without exposing its instance to UI. A fresh module would have been disconnected from match events. Use `careerFor(ctx.root)` in UI after host registration. Subscribe on the same root to `careerchange` for changes to the current fixture or career. A remount invalidates the old binding. For single-player mode use `launchCareerMatch(ctx.root, actions)` with the host's `restart` and `setPaused` callbacks. It arms the fixture, requests the reset and resumes. Show the returned fixture's names in the UI. Call `leaveMatch()` before switching to exhibition. Active career input should follow controls and precede animation sampling.

In a local run of architecture's actual `createLoop` from `cd4afabaf98e3349f9f7410d892c459803bf8ae9` with a replay of cycle 6 native events, 796 ticks produced one 3–2 win and five change notifications (creation, two sessions, launch and settlement). Power scaled from 1 to 0.9 through tick 655 only. `npm test` passed 21/21, production build and Chromium recovery passed. Actual menu buttons require UI integration. Next, inspect long-running training and player progression for a stagnant endgame.

## Cycle 8 · Training after mastery

Cycle 7 commit `9efba9b56d1befbec4ff64c674e35af303d04cc7`. In a scripted run with a balanced player, training the weakest skill and resting once at each stop produced all 99s at season 14 week 1. Only rest/rest remained. Advanced skills (85+) now lose one effective level per skipped stop up to four, with no permanent loss. A drill restores that discipline's form. UI can query `formPenalty(state, skill)` and `canTrain(state, practice)`.

The same 104-stop run yielded 13 legal plans at 94 energy, retaining all four 99 ratings. Tests cover the 21 legal sequences for a fully rested, out-of-form veteran and the season boundary. `npm test` passed 23/23. Build and native-stream Chromium recovery passed. Next, stress-test multi-season saves and invalid inputs, particularly imported scores and stability when storage is unavailable.

## Cycle 9 · Storage reconnect

Cycle 8 commit `78168615d6ef375a1da064f13dcd853bf94a6b65`. With an initial storage read exception followed by healthy storage, the same create/train/rest script returned unavailable/empty before this change and saved/loaded afterward. On a later action the module reopens the store and checks the complete prior action prefix before writing. Use `career.retryStorage()` to retry a pending result without spending another session or to resume a profile after an initial read failure. A conflicting offline profile remains exportable.

`npm test` passed 26/26 including a cross-player conflict after reconnection, `npm run build` and native-stream Chromium recovery passed. Next, inspect score import validation with malformed records and long multi-season histories.

## Cycle 10 · Backup compatibility and long-run reliability

Cycle 9 commit `60b9ef56b8ebdd2b2fea4b8d8ac1e5642802365f`. Before the fix only one of four representations of an exported backup loaded. A newline, indentation or a Unicode BOM broke the outer JSON comparison. The importer now validates the original embedded history independently of the envelope layout. All four load and altered histories still fail. A sparse two-slot games array containing only a home score previously awarded a win. Both sides are now explicitly validated.

`npm test` passed 29/29. A 100-season fixture (800 stops, 1,200 wins, 200 titles) restored identical state and byte-identical export below 250,000 characters. Build and native-stream Chromium recovery passed. Next, verify current tournament scheduling and interrupted bracket recovery with the latest tournament and host branches.

## Cycle 11 · Actual WASM matches

Cycle 10 commit `21a7168eaf197477030d02a78f8c31c7975b04d1`. Previous browser tests supplied scoring events. Added `node tests/career/wasm.mjs` for an integrated checkout after `npm run release`. It opens the Vite app in isolated Chromium, obtains the registered career instance from the host root and drives a second engine via the host's loop. The only local commands set power and serve when ready. No scores or contacts are supplied.

Combined Emscripten 4.0.10 build and 36 tests passed. Desktop and portrait WebGL entry checks passed separately at 960×540 and 390×844. Three native decisions, all 0–3 for a player who never returned a ball, completed after 26,591, 26,846 and 26,460 ticks. All nine game scores, three fixture IDs, native winners, match totals and serialized histories matched after reloads with zero page errors. This does not verify UI navigation, manual rallies or AI difficulty selection.

Peer revisions used in a disposable overlay only: architecture cd4afab, engine 01166a0, ball 239aa0c, paddle 8a59597, biomechanics 1201df6, AI b71a4e4, match 5fd4213, tournament 416bc3f and controls 0dfea3a. Next, verify joint career and bracket recovery at the end of a round.

## Cycle 12 · Mid-event checkpoint consistency

Cycle 11 commit `656fafc108319f452790c7de32c5d586f412c272`. Career and tournament previously needed separate writes even on a human win, allowing one half to go missing after interruption. A draw exposing `save()` now supplies its checkpoint to the same career journal write for quarterfinal and semifinal wins. Use `career.restoreDraw(Tournament.load)` on reload. It validates the edition, field, points, expected round, earlier winners, opponents and player-first game scores. The next stop automatically clears the old bracket. If unrelated matches advance after the player's last win, use tournament's save path for those additional results.

30/30 standalone tests and 37/37 combined tests passed. Both builds passed. The 32-draw check against Tournament 416bc3f restored all 40 mid-event checkpoints byte for byte. Mismatched scorecards were rejected. The three-match WASM regression still passed after these changes. Next, check fixture scheduling and launch with actual controls and pending host changes.

## Career entry · Pass 1

At `e8f04a3c68a233f1e89933f2b1429039f150ffa3`, activating a career in the browser required a programmatic call. Added an opt-in `?career` route for hosts that instantiate the career module. Implemented player creation, practice and fixture launch in a scoped native dialog. Ordinary exhibition URLs do not mount it.

The disposable integration build included architecture 48e0af8, UI 7c222e5, arena 8ff796e, lighting 0fccbd7, characters f4901b0, materials 569b6e8 and broadcast b449cb1. Type checking passed. Inspected Chromium captures of the real rendered court at 1100×660 and the layout after a switch to 390×844. Creating Ari Nouri, selecting Power and Rest and clicking Play match closed the dialog. The comparison column moved between rows, the opaque full-height phone view concealed the court, and the final preview omitted effective skills. Next, address those issues. For visual checks only, continued frame scheduling was suspended after a rendered WebGL frame. Live control checks use normal frame pacing.

### Entry pass 2

At cd8fd13 the training columns moved and users could not see the fatigue penalty at launch. Aligned the five drill rows, projected effective ratings, highlighted low energy, and added player/opponent and skill summaries. Type checking and the 1100×660 creation-to-launch path passed. Power at 74 energy showed 55 → 57, followed by 58 at 100 energy after rest. Inspection at 390×844 still showed 254 px unused below the launch button and a partially covered exhibition scoreboard. Next, fix mobile sizing, prevent background HUD conflicts and expose upcoming schedule and career results.

### Entry pass 3

At 0ab04e2 the route offered no season or record review, and the phone overlay left too much empty space. Added Calendar and Record pages with achievement names, permanent ratings and recent scorecards. Switched mobile to a bottom sheet sized by contents. A 390×844 Chromium run on the real 3D scene showed all eight stops without scrolling, the full record, and the court above a 591 px fixture preview. The game filled the viewport after launch and produced no console errors. Type checking passed. The exhibition HUD is still faintly visible behind the dimming layer. Next, expose save status and recovery, and check the new route against integrated main.

### Entry pass 4

At f67667a the setup page gave no way to recover a player or know if changes were saved. Added a file chooser for empty or damaged slots, an in-browser JSON export and a retry action for unavailable or conflicting stores. An occupied slot has no import control. The 390×844 Chromium 3D inspection showed the restore link and Record download button within the viewport. The mobile backdrop now obscures the exhibition scoreboard.

Synced to cf14115 after PR 13 merged. The first three passes on this baseline passed a release build, 154 tests with one skip, and WebGL entry checks at 960×540 and 390×844. This main revision compiled the static calibration fixture. In a disposable copy using native engine e7eff58, AI 84634f1 and tournament 8bcf615 on that baseline, three WASM matches and reloads passed with 79,617 total ticks and nine completed games. Next, provide an explicit route back to progression after the host displays the match result.

The production bundle passed `node tests/career/desk.mjs`. Chromium rejected an invalid file, restored a 147-byte export byte for byte in separate damaged and storage-blocked profiles, and reopened a launch-ready fixture after reload. No page errors occurred.

### Entry pass 5

At cc8e05d a match could be launched, but a player returning to the court after the result had no career continuation action. Added an end-of-match summary with player-first scores, rank movement, awarded points and an explicit Continue career button. The host still owns the result dialog. Choose View court to see the career summary. The button rechecks local storage before loading a fresh court. For failed saves the player can export or retry first.

With the gameplay overlay, `node tests/career/continue.mjs` used the visible profile and practice controls and ran a second native game loop to 26,328 ticks. The page displayed a 0–3 quarterfinal loss, 10 event points and rank 100 → 99. Continue reopened week two with all three 0–11 scorelines recorded. Inspected the result and updated record over the rendered arena at 980×620. The host scoreboard kept its initial 0–0 because the accelerated test used a separate engine. Type checking and the production overlay build passed. Next, exercise the full host via keyboard and add gamepad navigation to career setup. The record also needs singular nouns after the first match.

### Entry pass 6

At 643a41b gamepads could play the match but could not create a player or choose training. Added edge-triggered navigation with standard controller A, D-pad and left stick, keyboard arrows, a visible focus treatment and an optional preset name. Text editing still owns the horizontal arrows. A separate host modal suspends career controller polling. Fixed the Record page's singular nouns.

The production build passed 156 tests with one skip. A held confirmation produced one action across 200 repeated polls and none on reconnect. At 390×844 the Chromium controller test visibly focused Power, spent exactly two sessions, reached the match preview at 58 power and 100 energy, and activated Play match. This used a synthetic browser controller. The real 3D arena overlay also passed player setup and launch inspection.

The production gameplay overlay at 643a41b completed a full match through Space keypresses only, without a second engine. The shared result dialog declared Player 2 the winner, 0–3. View court showed the same result with three 0–11 games and rank 99. Continue career reopened the record with Ines Valo. The host still labels players generically and provides its reset action only to the UI module. To start another career fixture select View court then Continue career, which reloads the page. Play again starts a separate exhibition.

#### Reproduction

After `npm run release`, run `node tests/career/desk.mjs` and `node tests/career/controller.mjs`. With the gameplay engine present, run `node tests/career/live.mjs` for the full host or `node tests/career/continue.mjs` and `node tests/career/wasm.mjs` for accelerated scoring. Set CHROME to the Chromium executable. Only the optional capture flag writes images locally. Next, check the opt-in experience against further merged modules and make training and rank forecasts available during planning.

## Season planning · Pass 1

At a53acd5 Calendar showed a maximum event award without explaining what each earlier finish would earn. Added Rank forecast for the active event, including aging points, the rolling total and only the remaining reachable finishes. No progression is committed by opening it.

The 390×844 Chromium 3D inspection showed all eight stops when collapsed. Expanded at the first River Open, all four rows were visible, from 10 points and rank 99 for the quarterfinal to 80 and rank 92 for the title. The remaining stops scroll beneath. The career suite passed 32/32, including 96 finish comparisons against the reducer across three seasons. Next, make drill order and recovery transparent before committing sessions.

### Planning pass 2

Direct training previously spent a session before the user could compare two-drill sequences. Added Plan sessions, with reversible drill selection, projected permanent and match ratings, and an atomic trainPlan operation. Individual drill controls remain unchanged. The first typecheck found that runtime array validation had widened the session type. Fixed it and reran the build.

The production build and 33 career tests passed. An invalid second drill left both sessions and the exported save unchanged. A valid sequence emitted one change and left the prior checkpoint intact. In Chromium at 390×844, Rest then Power projected 74 energy and 57 power against Power then Rest at 100 energy and 58 power. Both previews fit above the action row. Lower ratings were still presented in green and the reason for the change was missing. Next, show the reason for any penalty and the effect of swapping order.

### Planning pass 3

The preview previously used the same green for a loss and a gain. Added signed deltas, distinct warning tones, intermediate energy values and a reason for fatigue and form changes. Swap order appears only for a different legal sequence and shows its final energy before activation.

The production build and 34 career tests passed after correcting the energy path argument in the recursive preview. Across four starting energy levels, all legal plans satisfied match rating + fatigue + lost form = trained rating for all four skills. The 390×844 WebGL scene showed three amber −1 deltas at 74 energy, with a clear warning. Swapping drills removed the losses and increased the Power gain from +2 to +3. The hidden Swap control may still consume directional navigation. Next, test keyboard-only and gamepad-only interaction before and after toggling it.

### Planning pass 4

Reproduced directional focus getting stuck on Next drill for session 2. The arrow handler still considered a hidden Swap button. Filtered hidden ancestors, focused the first enabled control, and made Escape return without spending sessions. An early sticky footer obscured the fatigue warning at 360×640. Removed it and condensed the editor heading for shorter displays.

The updated production keyboard test passed cancel via Escape and via button, swap, commit and reload. A browser hit test confirmed the fatigue warning receives input at its center and the rendered 360×640 arena showed all four rows plus both buttons. Synthetic controller navigation reached Cancel with Swap hidden, preserved both sessions and completed setup through launch. Next, verify rolling year-on-year ranking scenarios and make points at risk easy to see.

### Planning pass 5

A positive event award previously concealed an overall ranking loss when old points expired. Forecasts now include net points and rank movement. Returning players see the previous finish, opponent and minimum round needed to protect their rank. The post-match summary distinguishes the award from the change in the rolling total.

The full production build and 159 tests passed with one skip. An additional 64 reachable results across two seasons agreed with the forecasted net points and rank movements. In Chromium, restoring a synthetic season of eight titles into the visible file picker gave 960 points. A quarterfinal exit yielded +10, net −70, total 890 and rank 2. Reaching the semifinal retained rank 1. All five columns fit at 360×640. This tests aging using a synthetic history, with no claim of winning those fixtures through live play. Next, exercise the complete strategy and scoring path against the latest gameplay modules and handle low-energy plans that restrict the second drill.

### Planning pass 6

Changing the first session could silently replace an unaffordable second drill. The editor now states which drill changed, when rest is required and what energy remains. Unavailable direct drills show the required energy or peak form. A synthetic two-event history exercised the visible restore control in Chromium. The 390×844 arena view displayed 32 → 6 → 42 energy, a 26-energy requirement for Power and a seven-point fatigue cost. Cancel preserved both sessions, and a single remaining session at six energy correctly allowed only rest.

The production build and 159 tests passed with one skip. Reproduce with `node tests/career/planning.mjs`, `node tests/career/controller.mjs` and `node tests/career/defense.mjs`. The last uses deterministic test histories to check year-two ranking and restricted drills. The full-length `node tests/career/live.mjs` now goes through Plan sessions, Swap order and Use plan before playing the match. Next, verify optional tournament integration in a full gameplay build.

The full-length check passed on a disposable copy of cf14115 with these changes plus native engine eb70eca, native AI d25878e and tournament 7c3eb48. With keyboard serves and no attempted returns, the host reported 0–3, and career recorded 1–11, 0–11 and 2–11. Continue career reopened the opponent record. No score injection, time changes or second engine were used in that check.

## Shared match launch · Pass 1

At 30207ac the career knew how to read a draw but no single operation restored the correct round, ran other tables and bound the human. Added prepareAppearance to reuse department 20's registered observer, Tournament.load, createWorkerTable and advanceToPlayer. A preview owns no score stream until begin. Preparation releases the temporary worker, including on cancellation.

Type checking and 38 career tests passed. With gameplay engine eb70eca, AI d25878e (including src/ai) and tournament 7c3eb48, `node tests/career/appearances.mjs` ran a native CPU on the test player's side to exercise four complete draws in Chromium. The registered career and tournament modules processed 12 matches, 43 games, 781,176 ticks and 16 other-table fixtures. The adapter exactly matched the manually chained APIs on opponents, draw positions, scores and ticks, including two deciding games. This is a simulation regression, not an estimate of human difficulty. Next, verify explicit leave and teardown during a bound match.

### Shared launch pass 2

Two of six observer tests failed. Both leaveMatch and dispose kept the tournament binding active. The career now owns an explicit cancellation callback for that binding. Completion clears it before notifying listeners. A failed or cancelled stream releases the fixture without advancing the career, including cancellation signalled just before normal settlement.

Type checking and all 41 career tests passed. Repeated the four-draw Chromium integration against the same peers. All 12 match results, 16 secondary fixtures, 781,176 player ticks and final rank 56 were identical to the pre-fix run. Next, pass the seeded fixture identity, player names and difficulty to shared host actions.

### Shared launch pass 3

The standalone launch API previously called restart without an argument and returned no name pair. Both direct and tournament-bound fixtures now return a CareerMatch with names, eventTitle, bestOf, engineSeed and skill as well as the original numeric difficulty. Use the same pair order as the shared UI. Player 0 is the career player, even when second in the bracket. Draw seeds use the tournament fixture ID. Independent seeds use the career fixture ID. A cancelled reset does not unpause a different match.

Type checking and 43 career tests passed. The complete integration with architecture 6f7fb10, engine a7753ba, AI 32eb579 and tournament aca13d9 ran 12 player appearances, 16 secondary fixtures and 688,536 native ticks in Chromium. Each pair matched its bracket, each requested seed equalled tournament.fixtureSeed, and the engine adapter observed that seed on reset. Four club and eight advanced requests were generated. Architecture at this revision forwards the seed only. The native engine still uses the default advanced opponent. The cutoffs of 55 and 73 are provisional career tuning. Next, exercise names in the actual HUD and bind the shared actions to the career desk.

### Shared launch pass 4

The fixture contract existed without a way for the desk to request a shared reset and scoreboard. Added installCareerMenu for a host that replaces HUDs, or attachCareerHost for one that can rename its own HUD. The desk uses the registered host to launch and return between matches without reloading. The ordinary standalone route stays available when no host is attached.

44 career tests passed. In a Vite integration fixture, `node tests/career/menu.mjs` selects installCareerMenu in the menu slot of architecture 6f7fb10. This is a test-only substitution at the entry point. It does not change the installation in main. Actual 900×600 Chromium captures of the 3D court showed Sia Noor and Ines Valo on both the shared scoreboard and pause dialog with only one HUD. Inspection also found a clipped round name and an exhibition restart action on the career fixture. Next, address those issues on desktop and mobile.

### Shared launch pass 5

The exhibition restart could replay a completed fixture under the wrong seed. The career-specific HUD now accepts pause only, consistent with the tournament host. A compact on-air title retains the event and uses QF or SF where needed. The full round remains on CareerMatch.

Type checking and 44 career tests passed. The installer fixture on the 3D arena measured the 900×600 label width against its actual contents and showed River Open · QF without clipping. Inspected the pause menu with no restart and the 390×844 portrait view after Resume. Both retained Sia Noor and Ines Valo and a single scoreboard. Next, make the registered tournament bracket playable and recoverable directly from the desk.

### Shared launch pass 6

The player desk could not select a seeded bracket or return to it after a win. Added Enter seeded draw and Resume draw, cancellable worker preparation, and a guard against replacing an active bracket with the schedule. The regular schedule remains available before entering, including builds without the tournament module.

44 career tests passed. In the 390×844 Chromium fixture with architecture 6f7fb10, tournament aca13d9, engine a7753ba and AI 32eb579, `node tests/career/seeded.mjs` launched the registered observer from the desk and fed it the results of a second accelerated gameplay WASM instance. Sia defeated Lina Chen 11–8, 11–9, 11–5. Inspected the quarterfinal and the resumed semifinal after reload, which showed Hana Kiri and 88 energy. A separate run on eb70eca lost in five games and advanced the week. Next, test uninterrupted keyboard play through the attached host and handle interrupted resets.

### Shared launch pass 7

Two host regressions exposed incorrect publication of the next player's names before a rejected reset. The launcher now queues the reset, verifies the same host and active appearance, presents the fixture and verifies them again before unpausing. Rejected, cancelled and detached resets leave the journal untouched. The keyboard test distinguishes the record inside the career desk from names still present in the now persistent HUD.

46 career tests passed and the build succeeded. `HOST_MENU=1 node tests/career/live.mjs` with architecture e3a4d6b, the UI from 0b0176b and the newer gameplay peers completed an unaccelerated Space-only match in Chromium. The shared menu correctly declared Ines Valo the winner. The career recorded a 0–3 loss (0–11, 1–11, 3–11) and rank 99. Continued to Record with the engine paused, spent two sessions and returned to play against Omar Rafi on a fresh 0–0 scoreboard. Inspected the 3D calibration court screenshots for both states. One page navigation and one HUD throughout. Next, handle continuation when browser persistence is disabled.

### Shared launch pass 8

Disabling local storage stranded the player on the match result. An attached host can now keep going in the same tab, with a visible unsaved warning and independent backup and retry controls. A host without in-place restart still avoids a lossy reload. Compact landscape controls keep clear of the pause button.

The first 740×360 run found zero in-tab continuation controls. After the fix, `SESSION_ONLY=1 node tests/career/continue.mjs` completed 26,772 gameplay ticks on a second native instance, recorded the 0–3 loss, downloaded the backup, advanced the original tab to Lyon Classic, and restored the same week and opponent in a separate browser context. Inspected both the result controls and Record tab over the 3D arena. Build and 46 career tests passed. Next, accommodate both generations of the host's menu routing.

### Shared launch pass 9

Architecture 8815d75 with UI 8d1b9cd bypassed the legacy installer. The existing test showed Player 1 and Player 2. Updated the Vite fixture to model a branch before the two menu paths, and added separate round support to the career host. Use `installCareerMenu(ctx, actions, install, { separateRound: factories['../ui/index.ts'].handlesTournament })` when the career dialog exists. The test server selects that proposed branch. Application code is unchanged pending department 23 integration.

Inspected the legacy label River Open · QF and the modern version with f93d1e6, 8d1b9cd and aca13d9 on the real 3D court. The modern scoreboard showed Quarterfinal at 900×600, the pause menu showed River Open · Quarterfinal and the player names remained correct at 390×844. One HUD per route. The release on 0b0176b used the calibration engine, with 410 tests passed and two skipped, including 47 passed in career.

Extended the gameplay test on e3a4d6b, a7753ba, 32eb579 and aca13d9 through all eight stops. `node tests/career/appearances.mjs` produced 24 CPU-driven player fixtures, 79 games, 32 other tables and 1,411,632 native player ticks. Twelve fixtures placed the career player on each side of the draw. All seeds were distinct and matched the tournament. A backup loaded into season two with identical state, including rank one. The host received four club, eleven advanced and nine elite requests. The native opponent remains advanced until the shared reset API accepts the tier. Next, verify the combined route after the host adopts the installer and a skill-aware reset.

### Shared launch pass 10

With department 18 now in main, a left-handed club fixture initially opened the tactical review with right-handed advanced settings. Bind the player's hand and requested skill to the shared design session on launch. Preserve disabled guidance and avoid replacing a separate practice drill. The standalone desk and the proposed host installer both use this binding. Design settings control review only, without modifying native contact or claiming to set CPU behavior.

The initial browser assertion failed on the first quarterfinal. After the change, all 24 appearances agreed with the requested difficulty and left hand while guidance stayed off. The 1,411,632 gameplay ticks and season replay matched the previous test. All 49 career tests passed. The optional `HOST_MENU=1 SEEDED=1 node tests/career/live.mjs` also exercises the real keyboard path with a seeded draw. Next, check the integrated release after merging the shared departments.

## Standings and season records · Pass 1

The previous projection could tell a player their next rank, but the career API could not explain a past drop or identify the eight results currently counting. Added rankingHistory to reconstruct each exit, replaced award, movement and post-event rank from completed events only. The previous season supplies missing rows in the recent-match window. No fictional competitor results or new saved fields are needed.

Type checking and both new tests passed, including 64 event forecasts across eight seasons and backup replay at each rollover. With gameplay WASM built from a079f7d and the live registered modules on the calibration court, `node tests/career/appearances.mjs` verified 24 native fixtures, 78 games and 1,361,400 ticks. Eight title wins returned ranks 92, 80, 72, 56, 45, 32, 16 and 1. No quarterfinal or semifinal win added points early. Next, surface those counting events on Calendar.

### Standings pass 2

Calendar previously showed future outcomes only. Rank history now lists each counting event, season, finish, points, rank and movement. It marks the next expiring award. There is no history panel before the first award.

51 career tests and type checking passed. Restored a synthetic second-season backup in Chromium via the player desk. `node tests/career/history.mjs` found eight counting events, rank 2 on 890 points, a one-place drop at River Open and one expiring Lyon title after reload. Inspected the full 3D arena at 1060×760 and the narrow table at 360×640. Both dialogs had zero horizontal overflow. The table still leaves a question unanswered when an award and rank drop coincide. Next, expose the replaced points and deciding match for each event.

### Standings pass 3

The 10-point quarterfinal exit still showed a rank drop without its cause. Each counting row now opens the deciding result, the game card when available, and the calculation from previous total through expired and earned points to the new total. Event buttons work with directional controls and expose their expansion state. Only one event opens at a time.

Type checking and 51 career tests passed. The Chromium keyboard test in the 3D calibration scene used ArrowDown and Enter to open the 1–3 loss to Jun Kato. Inspected the desktop and phone renderings of 960 points minus 80 expiring plus 10 earned for 890. The next row showed 760 plus 200 for 960, with the first expansion closed. Both viewports passed the width check. Closing the last detail and reloading retained the history. Next, distinguish the current season's earned total from rolling points and recover completed seasons.

The full arena rerun of pass 3 on a079f7d passed as well. Both 1060×760 and 360×640 screenshots retained the focused event and readable score calculation.

### Standings pass 4

A season's earned points and the points still counting toward rank diverge at rollover. Added seasonReport, sharing the tally used when archiving the final event. Match and game totals include the current appearance as soon as it is recorded. Only completed events add to the season score.

52 tests passed. A second-season semifinal exit earned 20 season points while 900 counted for rank. The prior 960-point season remained intact. The native browser fixture compared each of its 24 results with the running season report, including all 78 games, then checked that the season closed and the new total was zero. Next, make the archive available from Record.

### Standings pass 5

Record did not show the past seasons already preserved by the career. Added Season records with current and archived matches, games, titles, points, starting and closing rank and all completed event finishes. The arrow controls retain focus when reaching either end of the archive.

Type checking and all 52 career tests passed. Restored a synthetic 24–0 season followed by a single first-round loss. `node tests/career/season.mjs` switched between 960 and 10 season points, confirming the archived game count of 72–24 and all eight titles. Inspected 1060×760 and 360×640, including the shared paused-desk route on ded20ee with UI 4df6234. The last stop was below the phone viewport and had no directional focus target. Next, make each archived match reachable without a pointer, show the score and compare last season.

### Standings pass 6

The archived list had no focus targets for the off-screen entries. Each event now opens its deciding score and any saved game card, with prior-season comparison when available. The heading avoids repeating the selected year. Only one match is expanded at a time.

52 tests and type checking passed. `node tests/career/season.mjs` on the combined host with ded20ee, 4df6234 and 89f4c17 showed the 1–3 quarterfinal loss and the previous title worth 80 points, for a 70-point decline. Inspected the 1060×760 full court and phone layout. Eight keyboard advances then opened the archived 3–1 Tour Finals win within the phone viewport. Next, verify gamepad input while the newer shared host pauses the court under the desk.

### Standings pass 7

The controller acceptance script timed out after 30 seconds on its first press with the paused career desk from ded20ee. A simulation tick cannot be the input polling clock while paused. A shared synthetic standard gamepad driver now presents distinct presses and releases across browser input frames. The season archive accepts the same test through GAMEPAD=1.

On the combined production browser build the revised controller test completed creation, plan cancellation, both drills and match launch. The gamepad archive test traversed the previous season, compared the 70-point decline and opened the eighth historical result. Inspected the 360×640 comparison and 390×844 match launch, including focus on the selected controls. No physical gamepad was tested. Next, verify release integration and address the pre-match view of seeded opponents.

## Seeded opponents · Pass 1

A prepared draw previously exposed only the selected opponent on the desk. Added drawPreview to read the tournament's seeds, results and feeder links. It does not run tables or change the bracket. The player's slot follows their entrant ID, so an eighth seed can appear second without reversing completed game scores.

A live Tournament unit test checked three stages, both winner slots and a completed 1–3 card including a deuce game. Type checking passed. In the Chromium gameplay fixture all 24 native appearances had exactly one current match, the correct remaining path length and the right opponent. The career player occupied each side 12 times. Next, expose the field and the remaining route from the desk.

### Seeded opponents pass 2

The player only saw a single opponent and an entrant count. The seeded draw button now opens all seven pairings across three round selectors, including the player's route, unresolved entrants, table assignments and seeds. On the shared app candidate (architecture ded20ee, UI 4df6234, tournament 89f4c17), Chromium at 1060×760 and 360×640 displayed seed 8 Mina against seed 1 Lina Chen. The four, two and one pairings opened, Back to match preserved the active fixture and Return to schedule restored Ines Valo. Typecheck and all 53 career tests passed. On the phone the fourth quarterfinal extended below the fold, with no focusable row for a controller. The first card also hid the QF 1 identifier used as the next round's source. Address both in pass 3.

### Seeded opponents pass 3

Pairings now carry a round identifier and a focusable link to the exact feeder destination, including the previously unreachable fourth quarterfinal. Both keyboard and a simulated standard controller moved six steps from Quarterfinals to QF 4, followed it to SF 2 and reached the final. Measured zero horizontal overflow, a fully visible focused fourth card on the 360×640 phone and inspected the desktop draw on the arena court. Typecheck and 53 career tests passed. The latest combined host (architecture 0d86c3d, UI 70dcf02, tournament 89f4c17) displayed Sia and Lina Chen, then resumed Hana Kiri after an accelerated native 11–8, 11–9, 11–5 win. The earlier pairing showed only aggregate games. Next verify individual scores in the displayed entrant order.

### Seeded opponents pass 4

A restored draw now displays each game's points beside its entrant, including a separate You label and match total. After a native CPU test win from the second bracket slot, the 320×568 and 1060×760 views showed Lina Chen 8, 9, 5 (0 games) and Sia 11, 11, 11 (3 games). Zero horizontal overflow. Following the result returned to the expected semifinal against Hana Kiri. The combined host on 0d86c3d and 70dcf02 issued exactly two native reset calls in a separate trace, with 0 at startup and 1392468164 at launch. That resolves the earlier draw seed mismatch. Difficulty still depends on native support. Typecheck and 53 career tests passed. Next account for previous meetings with each opponent, which disappear from recent form after the 24th newer result.

### Seeded opponents pass 5

Recent form forgets an opponent after 24 more matches and archive finishes omit earlier rounds. Credit every actual opponent once in the existing reducer. Keep totals and three cards per rival, rebuilding from version 1 actions without expanding saves. A 33-match restore recovered a 1–3 series missing entirely from recent form, with 6–9 games. All 54 career tests and typecheck passed. In the browser, the accelerated native player faced 24 seeded opponents across 78 games in eight draws. Each result matched an independent grouping by actual opponent. The full season replay matched the live state. Next surface that record when selecting a fixture and verify changing the draw cannot leave a stale opponent.

### Seeded opponents pass 6

The fixture now offers the player's series record when the opponent has appeared before. It shows match and game totals plus the three latest tournament stops, including individual games only when recorded. The browser restored a 1–0 series against Ines Valo with 3 games won and none lost. Entering the seeded field replaced Ines with Sol Marin and removed the previous record. Returning to schedule and reloading restored it. Zero overflow at 1060×760 and 320×568. Typecheck and 54 career tests passed. Next check the full record when an opponent has multiple five-game encounters and support controller inspection without losing the launch action.

### Seeded opponents pass 7

Opening three five-game encounters with the controller placed the first detail at y=567.86 on a 568-pixel screen and split an 18–20 game over two lines. Reveal the expanded series immediately and wrap whole game pairs. The repeated controller test put all three cards between y=257.86 and 560.06. All 15 score pairs fit without horizontal overflow and one further directional press reached Play match. Desktop restore and schedule change also passed, along with typecheck and 54 career tests. Next verify the UI against the newly integrated native match and both host return paths.

### Seeded opponents pass 8

On the integrated main 956c56e, a native quarterfinal against Lina Chen ended 11–3, 5–11, 8–11, 13–11, 11–6. A recovered semifinal against Omar Rafi showed all five game scores in the correct slots. However, before the first win the shared Leave fixture → Return to career route changed Lina Chen to scheduled rival Ines Valo. Remember the seeded selection in tab storage only after launch, then prepare the bracket from verified career data on return. The phone test now restores Lina Chen and leaves the journal byte-identical. Explicitly switching back to the schedule and reloading restores Ines Valo. Storage denial falls back to the scheduled fixture. Typecheck and 56 career tests passed. Next test score and player identity in the host's two result paths through the pause-menu entry.

### Seeded opponents pass 9

The original input reader ignored a controller's Back button and could activate the focused card when Back and Confirm arrived together. A failing test reproduced the missing action. The updated reader gives Back priority and ignores held or reconnected presses. Back and Escape now leave the bracket, planning editor or pending worker without launching or spending a session. On the combined 956c56e browser build the controller and keyboard independently returned from the final to Mina against Lina Chen, with focus visibly restored to Seeded draw. All 57 career tests and typecheck passed. Next complete native player-profile checks through the entry menu and actual host score feed.

### Seeded opponents pass 10

A result under Latest matches gave the opponent and score without its event. Each entry now identifies season, stop and round and exposes whole game scores, with focus for directional controls. A 360×640 controller check reached all six results across two seasons. The exercise used one aggregate-only result and verified no invented scores. All 57 career tests and typecheck passed.

The new `node tests/career/profile.mjs` enters via the exhibition pause menu, launches a seeded fixture, accelerates the real application's loop and compares the score display against native point events. The driver supplies native CPU commands for side 0. Against main 956c56e the host loaded the left-handed profile and requested club, reset at [0, 1392468164], and showed Ari Nouri and Lina Chen. All 90 point displays agreed. The win took 115,177 ticks at 11–3, 5–11, 8–11, 13–11, 11–6. View court, Continue career, Record and reload led to Omar Rafi with a single HUD. An initial 150-second timeout under software rendering was resolved by batching more loop calls per presentation and tracing each game.

`RELOAD=1 LOSS=1 node tests/career/profile.mjs` sent serves only. It checked 33 point displays across 26,751 ticks. After three 0–11 losses the result menu showed 10 event points, rank 100 to 99. Return to career and the next seeded draw reached Nora Kehl. Both runs inspected the saved scores and next HUD. The native engine on this baseline still defaults to advanced. Next measure whether career attribute limits change the intended service action.

### Service calibration pass 1

Using the same native engine and seed 1392468164 from main 956c56e, a 270-command balanced-player sweep found 51 changes to the requested short-serve classification after career applied ratings. The largest second-bounce depth shift from the unrated command was 121 mm. Preserve depth and the first 0.40 of serve power, applying the rating to the remaining drive. This keeps tactical control while retaining limits on harder serves, spin and lateral aim. The same sweep saw zero classification changes and at most 24 mm of depth shift. No physics or native result was modified.

`node tests/career/service.mjs` opened the normal career desk, chose each style and launched a seeded draw. The test used the registered career player, real controls mapping and an independent WASM instance. All 810 rated trials and their paired controls bounced on both table halves. Maximum depth differences for balanced, attack and control were 24, 23 and 24 mm. Typecheck and all 60 career tests passed, including 219 held-key duration samples. Next compare the command while charging to the exact release and audit wide placements.

### Service calibration pass 2

The change at release exposed a mismatch with held commands. A test sampled the real gamepad mapping for all combinations of three horizontal and three vertical directions, three trims and 13 charge durations. All 351 held commands differed from their same-instant release, with maximum depth and power jumps of 0.05467 and 0.05333. Apply the service limits throughout the near player's service preparation. Identical samples now have zero difference in both aim axes, spin and power. The release flag remains an edge. All 61 career tests and typecheck passed.

A separate browser sweep using the real registered career and native engine compared the 351 rated releases before and after this adjustment. The logged landing coordinates, speeds, spin magnitudes and event sequences were identical. No charge reversal or net contact occurred. Next check how reduced spin and placement affect short service in the wide corners across different starting positions.

### Service calibration pass 3

A registered balanced player at three lateral positions, three directions and six durations produced 127 reversals of outgoing rotation across 864 paired short-serve samples. At 180 ms on centre with −0.8 trim, native output changed from +63 to −40 rpm. The command opens the blade before it can cut. Preserve the adjustment through −0.80 and apply the spin rating only to extra cut or topspin. The centre sample now stays at +63 rpm. Maximum cut at that duration still reflects skill, +231 vs +256 rpm. The same browser sweep in `node tests/career/service.mjs` recorded no reversals, 864 legal pairs and maximum second-bounce depth change of 11 mm (rounded after measuring). The other 810 pairs across the three profiles all landed and preserved intent. Typecheck and 62 career tests passed. The training test checked 201 trim positions. Next investigate centre-line crossings from wide starts.

### Service calibration pass 4

The second bounce changed sides of the centre line in 17 of 1,440 paired placements from three starting positions. Maximum lateral drift was 25 mm. Keep absolute service aim on both axes and retain precision effects on moving rally shots. Repeating the sweep gave one centre-line change, from −2 mm to +1 mm, and maximum lateral drift of 3 mm. Five near-zero spin readings changed sign around neutral, all starting below 0.7 rpm in magnitude. All 1,440 pairs landed on both halves. Full-stick movement over 20–100 ticks from either side also kept lateral drift within 3 mm in 1,080 paired serves. Next check whether slower setup movements produce the same result.

The committed browser suite adds 120 cross-court cases from wide positions, with no crossings starting more than 5 mm from centre, no illegal landings and at most 3 mm of lateral drift. All 864 paired short serves retained spin direction. All three starting profiles passed the 270 touch/drive cases. Typecheck and all 63 career tests passed, including the effect of precision practice during rallies.

### Service calibration pass 5

At a slower 0.45 lateral input, applying the player's footwork rating during unopposed service preparation displaced the start by 13, 55, 97 and 139 mm after 60, 120, 180 and 240 ticks. Preserve setup motion before serving. The same 864 native trials now had identical starting positions, with maximum second-bounce lateral error down from 15 to 3 mm. All pairs landed on both halves.

The browser test also repeated the eight setup positions with identical output, 810 touch classification cases, 864 spin cases and 120 cross-court placements. Typecheck and all 64 career tests passed on the 956c56e integration. A new controller test checks that footwork practice still extends movement while receiving and during rallies. Next recheck all adjustments against the changed native serve model in 09adcdd, which now supplies a neutral blade angle.

### Service calibration pass 6

Main 8c8f392c now includes 09adcdd, where native contact computes the neutral service brush. Under this model the pass 3 workaround removed the effect of practice in all 324 partial cuts at trims −0.2, −0.4, −0.6 and −0.8. Keep the native neutral point and apply the same rating multiplier to either sign. Across 1,053 paired commands using the updated native engine, raising spin from 55 to 58 now increased outgoing spin magnitude for all 972 nonzero samples and kept all 81 neutral samples unchanged. No pair missed a table half. The native simulation and input bindings were unchanged between the 11ae7e1 calibration build and 8c8f392c.

On 8c8f392c, typecheck and 64 career tests passed. With the actual gameplay WASM, `node tests/career/service.mjs` exercised the three profiles, 810 classification pairs, 864 short serves, 120 wide placements, eight movement checkpoints and 99 paired practice samples. No touch/drive or short-serve spin reversals occurred. Maximum lateral shift in the wide test was 8 mm. Practice increased all 90 nonzero samples with no direction change and kept nine neutral samples identical. Next verify an actual keyboard serve from launch to both table contacts.
