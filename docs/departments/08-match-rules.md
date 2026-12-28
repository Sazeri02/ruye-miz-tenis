# 08 · Singles match rules

## Integration

Include `match/studio.hpp`. Keep one `tt::match::Match` per contest, initialized
with an odd best-of length and the resolved choices of server and ends.
Player A and B are stable IDs 0 and 1. Resolve world Z to a court with
`occupant(rules, z)`. Use `score().nearEnd` for changes of end, including
at five in a decider. Never swap the score arrays.

1. In time order call `auto d = rules.apply({snapshot.tick, action, player, toss})`.
   Use `Action::TossBall` at intentional launch, then `Strike` with measured
   `Toss` facts for the service. Missing facts fail closed. A doubtful service
   can receive one warning per server in a match. A clearly illegal serve
   always costs a point.
2. Route each distinct contact once. `TopBounce` includes top edges, excludes
   vertical faces. Send `Net` for the ball, `PlayerNet` for an offending person,
   and `ThroughNet` for a ball through the assembly. Out means definitively
   dead, including missed toss, vertical face, floor or missed end line.
   Net alone never decides a service. A ball returning over the net after
   a legal bounce is still playable. Use `Obstruction` only for an unbounced
   ball above or moving toward the surface. Coalesce accidental double contacts.
   Send `ReceiverUnready` only after verifying no attempt to play.
3. For each accepted event call `tt::match::publish(rules, d, snapshot, events)`.
   This appends scoring calls to existing physics events. Reserve three slots.
   Overflow returns false after writing the score, without appending a partial
   set. Warnings map to let. Rich reasons and drill outcomes stay in Decision.
   The engine owns contact and serve notifications and presentation delay.
   Hold all completed singles rallies in the v1 dead-ball phase until
   recovery ends. An unscored let uses phase point and event Kind::let.
   Only a Kind::point award increments scores. The engine must release
   the presentation to ready after the break.
4. On `d.rallyEnded()` archive `lastRally()` with the engine input stream and
   reset the physical ball. The record contains tick bounds, seed, unique
   attempt number, stroke/return/net counts, reason, winner and both scores.
   Retain the final score until `NextGame`. Match completion is terminal.
   ServePractice ends on legal landing or fault. RallyPractice begins with
   `Feed` from the configured server. Drills never advance the score.

Basis: [ITTF Statutes 2026, chapter 2, pp. 40–45](https://db.ittf.com/sites/default/files/public/2026-02/2026_Statutes_v1_consolidated_clean.pdf#page=40),
especially 2.5–2.14. Standing singles only. Equipment, visibility and
officiating judgements require external observations.

## Close calls and replay evidence

- Use the incoming ball at the instant of the server's strike to judge descent
  and clearance under 2.6.2–4. A brush can reverse vertical speed. The last
  sample uses only the elapsed portion of that tick when estimating the apex.
  The public snapshot still describes the outgoing ball. A reviewer can
  independently check the sampled rise and last full incoming tick.
- For obstruction under 2.5.8, the engine checks whether the incoming centre
  is over the surface, including the strip near a sideline. Outside it, the
  approach test uses velocity toward the nearest point on the table. The
  contact-only adapter retains its uncertainty band for callers without a
  measured centre. A netted service obstructed by the receiver is a let
  under 2.9.1.1. A netted service that misses the receiving court costs a point.
- For 2.5.14 and 2.10.1.4, wait until the entire ball has crossed the extended
  receiving end line. Apply the swept contacts first. A legal rim bounce keeps
  the ball playable beyond that line. Check an alleged top contact by distance
  to the nearest point on the rectangle, including the corners. These sphere
  and direction tests are simulation choices. The [reference ledger](../reference/observations.json)
  provides screen observations and annotations. It does not measure these calls.
- Formatted singles archives check whether the toss, return counts, winner
  and reason agree before announcing a score. A let does not spend an
  opportunity at deuce. The optional Wasm export `tt_engine_best_of()`
  supplies the exhibition format for game and match point labels. Explicit
  fixtures still supply their own format. Older builds can omit this export.
- `failedReturnEvidence` requires every frame from the strike through the
  award. Provide `View::FixedCourt` for a stationary court or use the default
  `View::FollowA` for engine history. In a shared tick the sequence of contacts
  distinguishes a net before the receiver strikes, a live deflection and a
  dead-ball contact after a wrong-court bounce.

Run the native and Wasm match tests with the SDK active. After a release
build, the stress comparison also checks the score decoder, match format,
history and keyboard play. The browser command plays a full exhibition.

```sh
npm test -- native/match/tests/rules.test.mjs
QA_RELEASE=1 MATCH_STRESS=1 npm test -- native/match/tests/rules.test.mjs
node native/match/tests/browser_match.mjs --strict-labels
```

In this best-of-five keyboard exhibition, Player 2 leads by two games and
10–0 in game three. These Chromium frames show the call
[before](08-rules-evidence/before.png) and [after](08-rules-evidence/after.png)
passing the exhibition format to the scoreboard. Winning the next point
ends the match.

## Verification

From the repository root with C++17 and Emscripten 4.0.10 activated:

```sh
mkdir -p build/match
sources="native/match/src/studio.cpp native/match/tests/match_test.cpp"
g++ -std=c++17 -Wall -Wextra -Werror -pedantic -Inative -fsanitize=address,undefined $sources -o build/match/test
build/match/test
em++ -std=c++17 -Inative -O2 $sources -o build/match/test.cjs
node build/match/test.cjs
```

## Iterations

1. Baseline 103eb86 had no match adjudication. Added C++ state machine,
   practice modes, replay summary and v1 adapter. GCC 14.2 ASan/UBSan and
   Emscripten 4.0.10 under Node each passed 2,431 checks, including a 112–110
   decider, serve legality, net obstruction and atomic point/game/match calls.
   Native CMake executable and npm run release passed. npm test found zero
   frontend tests. The app only displays a status line on this baseline.
   Next gap is ITTF 2.15, including time, interruption and return counts.

2. At cycle 1, GameClock and RequestExpedite were absent. Implemented ITTF
   2.15. Send GameClock with cumulative activeTicks in 240 Hz units for this
   game, excluding pauses. Send RequestExpedite only for mutual agreement.
   Native sanitizer and Wasm passed 2,805 checks. No start at 143,999 ticks,
   start with let at 144,000, 17 versus 18 points checked, receiver wins on
   legal landing of return 13, one serve per player persists after NextGame.
   Next issue is converting physical service trajectory into observations.

3. In a ballistic 240 Hz fixture with gravity 9.81 m/s², sampling heights
   alone measured a 160.00 mm toss at 159.98979 mm. Added
   `match/toss.hpp` with TossTracker. Supply launch state and Release at
   TossBall, call sample each subsequent tick with pre-contact ball data,
   visibility and arm clearance, then read the Toss for Strike. A false
   return means invalid telemetry. Reject the tick instead of scoring.
   Uses linear vertical velocity to interpolate the apex. The model requires
   the full sphere above and behind the planes. Near-vertical and spin-free
   judgements are inputs. Both builds passed 4,439 checks. All 22 cases from
   159.95–160.05 mm at 0.01 mm spacing across both ends were adjudicated
   correctly, with missing samples and NaN rejected. Next, atomically couple
   a whole tick to engine state so event overflow can never advance a score.

4. Direct publish could update the score before an event-buffer overflow.
   Added transactional `consumeContacts(rules, candidate, events, &toss)`
   to replace steps 1–3 for raw batches. Send Kind::serve for intentional
   launch, Kind::paddle with stable player ID for strike, table/net/floor
   for physics. Supply the Toss pointer on the service strike. The table
   centre Y above 0.76 identifies a top/rim bounce. Use typed actions for
   special officiating decisions including obstruction. Do not send already
   adjudicated events. Call after advance_tick on a candidate snapshot,
   committing only when ok() is true. Keep Match alongside the snapshot in
   rollback saves. No external mutable state in an engine System callback.
   Both builds passed 4,545 checks including 11 full-buffer rollbacks and
   retries. Also corrected the drill feed being counted as a completed return.
   With engine 49411e3 and ball eaf9ae3 read-only sources on baseline 103eb86,
   native and Wasm logs matched for both initial servers. Real ball steps
   after a fixture strike produced bounces on ticks 26 and 132 and one point
   on tick 282. The toss and stroke are scripted, not generated by paddles.
   Reproduce when both dependencies are present with

   ```sh
   g++ -std=c++17 -ffp-contract=off -Inative native/match/tests/engine_ball.cpp native/match/src/studio.cpp native/engine/src/engine.cpp native/ball/src/ball.cpp -o build/match/integration
   build/match/integration
   ```

   Next, make score calls actionable at deuce and match point and verify
   their perspective under server and end changes across complete contests.

5. Raw scores lacked next-server ordering and game-ending winner priority.
   Added `match/umpire.hpp`. Call `cue(rules, decision)` immediately after
   adjudication. For the initial score use Decision{Call::GameStarted}.
   Signal game/match point for the player who can win on the next rally.
   Towel cues are optional opportunities during play, not forced pauses.
   Based on [ITTF 3.4.1 and 3.4.4](https://db.ittf.com/sites/default/files/public/2026-02/2026_Statutes_v1_consolidated_clean.pdf#page=55).
   GCC ASan/UBSan, Emscripten 4.0.10 in Node and a separate Wasm fixture in
   headless Chromium passed 1,259,746 checks each. A seeded independent
   score oracle tracked 1,024 matches across best-of 1, 3, 5 and 7, 64,310
   points, 30,521 changes of server, 6,805 game points, 2,004 match points
   and 1,169 deuce calls. Native CMake and npm run release passed. Chromium
   displayed the baseline status and loaded the release Wasm at 240 Hz.
   The app does not yet route inputs to gameplay. Next, verify department
   match state survives rollback and seek during active service and deuce.

6. Before this fix a receiver paddle arriving before a legal first bounce
   rejected the tick. The optional batch adapter now distinguishes a clear
   volley above the table, a net-serve obstruction, and a missed shot beyond
   the end line. Near the perimeter the contact point alone cannot resolve
   travel direction. On NeedsTrajectory, supply Flight::TowardsSurface or
   Flight::AwayFromSurface based on incoming motion. Native and Wasm ran
   1,259,844 checks including all 16 combinations of initial server, ends,
   net and beyond-end contact, plus both directions outside the sideline.
   With architecture 5757bbf, engine c7a117e, ball c132d71, paddle 8ab9d6e,
   biomech 4038959 and AI 3bd7d2a in a separate tree, the scripted fixture
   scored at tick 280. The combined release passed the architecture browser
   check at 960×540 and 390×844. This engine revision had no serve path yet.
   Next, exercise the newer engine's measured service and rollback path.

7. Tick bounds alone lost service highlights and game-ending calls during
   replay. Added optional impact and bounce timestamps, measured strike
   facts and finish flags. Zero is a valid tick. Tests now resume a deuce
   rally mid-toss and compare every marker through match completion. Both
   GCC ASan/UBSan and Emscripten passed 1,260,011 checks. Integrated engine
   7359e64, controls 9ca3274 and UI b8c4ac7 with the other cycle 6 revisions
   in an isolated tree. Both builds replayed tick 48 to 480, reaching 1.259077 m,
   one stroke, two bounces and one point. Release packet trace was launch 1,
   contact 96, bounces 125/248 and point 408. Headless Chromium ran the real
   app via `node native/match/tests/keyboard.mjs` after npm run release.
   Two Space taps yielded 1–0 then 2–0 and changed server on the second point.
   The browser test requires the integrated app, UI selectors, Playwright
   Core and Chromium. Architecture's desktop/mobile entry checks also passed.
   Next, inspect near/far projections across game and deciding-end transitions.

8. With engine cb1ad35 the first game changed from 0–1 to 1–0 at tick 8,985
   of seed 0. The court rotated while input owners stayed fixed. Engine
   5343ce6 corrected the typed path. Our optional batch interface now accepts
   View::FollowA for the player-relative v1 input frame. The default
   View::FixedCourt preserves absolute observations. Use courtBall for
   toss tracking when starting in FollowA. Never rotate twice.
   Both builds passed 1,260,091 checks. The competition.cpp fixture compared
   every public tick with independently counted award events. Using 5343ce6
   and the remaining cycle 7 peers, seeds 0–3 completed in 26,580, 26,772,
   26,722 and 26,618 ticks. All four no-swing contests correctly ended 0–3
   after 33 points. Native and Wasm traces matched. Release, desktop/mobile
   entry and keyboard tests passed. An AI return now changed the two keyboard
   scores to 0–1 and 0–2. Run competition.cpp with C++17 and all native
   department source units except the contracts bridge. Next, ensure npm
   test actually executes the rules suite on the seed branch.

9. The baseline npm test succeeded without running match checks. A Vitest
   entry now compiles and runs the C++ oracle when a C++17 compiler exists.
   With emsdk active it compares the Wasm output byte for byte. Native npm
   test passed in 1.73 seconds and the dual run in 3.14 seconds here.
   The integrated tree passed all five Vitest cases. In a separate mutation
   experiment changing only 160 mm to 159 mm made npm test fail at the toss
   boundary assertion. The release build passed with the original threshold.
   Next, probe net and out faults where a physics tick contains more than
   one impact and verify exactly one terminal umpire call.

10. A one-tick service and fault batch could be submitted a second time
    and award another point. Reject a new rally at the exact terminal tick,
    reject scoring events anywhere in a raw contact buffer, and coalesce
    identical adjacent paddle samples. Eight combinations of net, wrong
    court and duplicate contact each emitted exactly one terminal call
    and rejected both raw and already-published retries. Native sanitizer,
    Node and separate Chromium Wasm fixture passed 1,260,181 checks each.
    npm test passed with emsdk enabled. Four integrated matches retained
    the same 106,692 total ticks and 132 points as cycle 8. Next, check
    whether interrupted or expired game-clock observations can obscure
    scoring calls during a replay or between games.

11. GitHub Actions job 160522739190 failed in the new npm test on Ubuntu
    at match_test.cpp line 347. The runner rejected assignment of an empty
    braced initializer to Snapshot. Use named value initialization for
    Snapshot and Events. Local dual npm test, native CMake executable and
    npm run release passed. Verify the replacement remote job before review.
    Next, continue the clock and interruption checks from cycle 10.

12. Replacement GitHub Actions run 51919527713 passed at 5b2ebc5.
    Unused time-outs and interval time were missing from the match state.
    Added ITTF 3.4.4.2 time-outs. Submit RequestTimeout with a player ID
    between rallies. Two claims on the same tick consume both allowances.
    Submit Resume for each claimant or IntervalTick on each simulation
    tick until 14,400 elapsed ticks. Input and active game time are blocked
    during the interval. Expose waiting players via timeout().waiting(player)
    for the umpire's white card. A new game never restores the allowance.
    GameClock observations now remain safe after expedite activation.
    Calls and indicators are native only pending app integration.
    Both builds passed 1,260,298 checks including simultaneous requests,
    early return, separation from expedite and the 14,399/14,400 boundary.
    The four integrated contests retained identical results. Next, inspect
    phase and interval semantics with the latest integrated replay build.

## Bounded replay intervals

1. On release packets from architecture 48e0af8, engine 879b147, ball
   f211bfe, paddle ee23263, biomechanics eafbaf2, AI 89c5e1c, controls
   29147e0 and UI 7c222e5, reviewing the three most recent points revealed
   519 expired opening serves with available scoring frames and 135 fully
   expired points. Added `match/review.hpp`. Pass a completed Replay,
   history.oldest() and the current tick to clip(). A missing result means
   the decision cannot be played. A partial result starts at the oldest
   retained tick. Skip markers for which contains() is false.
   With the above peers, native and Wasm window.cpp reproduced 1,338
   complete, 519 partial and 135 expired clips over 680 points. Every
   available decision produced exactly one point for the expected player.
   Both standalone suites passed 1,300,588 checks including inclusive and
   overflow bounds. Next, avoid including the preceding point's call when
   an editor requests several seconds of pre-roll.

2. A three-second lead included the previous point in 664 of 680 clips
   from the same 16 release matches. isolatedClip() now accepts previous
   and next rally records and keeps their scoring frames outside the cut.
   Invalid or reversed neighbours are rejected. Integrated GCC and Wasm
   each dropped previous-award overlaps from 664 to zero without dropping
   any requested scoring frame. Both standalone suites passed 1,300,611
   checks. Next, provide a bounded index for recent rally neighbours that
   cannot retain abandoned outcomes after a replay rollback.

3. A plain list of rally summaries can retain abandoned scores when the
   engine restores an earlier checkpoint. Added RecentRallies<N>, an
   optional fixed-size index separate from engine state. Record each
   terminal Replay, rewind to the restored tick before corrections and
   clear on a new match. Age zero is newest. Both suites passed 1,322,289
   checks including 1,000 insertions with a four-entry buffer, restoration,
   an alternative winner for the abandoned ID and invalid seeds and gaps.
   Integrated replay retained the same 680 points and zero call overlaps.
   Next, bound pre-roll when the previous record has already been evicted.

4. A one-entry index admitted the preceding score as soon as the record
   was evicted. Preserve one cut boundary across wrap, and suppress unknown
   lead-in when attaching mid-match. A fresh first rally can still request
   full lead-in. Native sanitizer and Wasm passed 1,322,299 checks. In
   both integrated runs, a one-entry index handled 664 evictions without
   exposing the previous call. Next, let a broadcast reader choose a
   bounded finishing sequence for long points using real strike markers.

5. Of 1,857 available replay segments, 879 exceeded a two-second budget.
   finishClip() prioritizes the point decision, then retained last-stroke
   approach, then available aftermath. Budgets count inclusive 240 Hz
   samples. All 1,857 cuts fit 480 samples and preserved their scoring
   frames. 1,731 included a last strike. Native and Wasm logs matched.
   The standalone oracle passed 1,326,151 checks including one-frame cuts,
   missed toss, reversed bounds and 960 budgets. Next, validate release
   build and Vitest against the merged baseline and rerun on the combined
   app as the live engine becomes available.

   Run the optional integrated fixture after the engine with
   `engine/replay.hpp`, ball, paddle and AI have been installed:

   ```sh
   mkdir -p build/match
   g++ -std=c++17 -O2 -ffp-contract=off -Inative native/match/tests/window.cpp native/*/src/*.cpp -o build/match/window
   build/match/window
   ```

6. On merged base cf14115 with engine e7eff58 and AI 84634f1 the 637-point
   run yielded 1,747 playable segments. 155 lacked a retained blade strike.
   Preserve the last table and net times in the decision record. focus()
   prefers a blade hit, falls back to a recorded net or table event, and
   returns empty when no real contact is available or the cut has one frame.
   Native and Wasm traces agreed on 1,619 markers including 27 fallbacks.
   Verified each against its replayed event kind. All 1,619 passed the actual
   broadcast 2d26989 planReplay impact-time check. For the remaining 128,
   omit a contact edit. No camera hook or UI playback was installed.
   Use the window command above with -DTT_MATCH_EXPORT_CUTS and pipe its
   output to `node native/match/tests/camera.mjs` with broadcast and Vite
   present. GCC and Wasm passed 1,326,162 standalone checks. The integrated
   release with characters b2f6355 and animation 98148d9 passed all 156 tests
   using QA_RELEASE=1, and two keyboard serves advanced the score to 0–2.
   Next, test whether marker selection can retain meaningful ending contacts
   during unusually long rallies and whether recorded strokes belong to the
   served point rather than a previous retained clip.

7. A stale lastStrike from pre-roll was accepted for the current rally
   and two matches ending at the same tick could share an edit. Check
   completed metadata and marker bounds before indexing or editing.
   Bind each clip to the attempt, seed, decision, winner and reason.
   Neighbour records must be adjacent attempts in the same match.
   Native ASan/UBSan and Wasm passed 1,326,186 checks. The same 1,619
   real event anchors still passed broadcast timing. The release-enabled
   combined tests passed all 156 cases. Next, verify scoreboard outcomes
   on practice sessions and the replay distinction between a failed feed
   and a missed return.

## Practice adjudication

1. The first 700 real ball trajectories gave 152 valid feeds and 548
   missed feeds. Every miss was recorded as a trainee win. Distinguish
   a failed feed before the first legal bounce from a missed return
   afterward. RetryFeed with reason BadFeed resets without a score or
   umpire point. Store mode on replay records and cuts. Native and Wasm
   now give zero false wins over the same 700 attempts, preserving 152
   valid feeds. The standalone suite passed 1,326,205 checks on each
   target. Reproduce with the following command. Next, retain measured
   serve and return landings for target assessment.

   ```sh
   g++ -std=c++17 -O2 -ffp-contract=off -Inative native/match/tests/feeds.cpp native/match/src/studio.cpp native/ball/src/ball.cpp -o build/match/feeds
   build/match/feeds
   ```

2. Drill outcomes did not retain where the ball landed. Added compact
   optional millimetre coordinates for the opening service/feed and first
   proper return. The raw adapter records both. Typed callers can pass
   placementAt(centre) to TopBounce. Always use fixed court coordinates
   after any camera transformation. Positive rightMm is the striker's
   right, depthMm is distance from the net. Project rim contacts onto
   the playing surface. Both builds reported 0.49839 mm maximum per-axis
   error across the 152 legal feeds with zero false wins. The standalone
   suite passed 1,326,221 checks. Next, evaluate a called target without
   crediting an unmeasured landing or a replayed serve.

3. A session could tell that a serve landed, but could not distinguish
   accuracy from legality. Added `match/practice.hpp` with assess(replay,
   target). Evaluate the serve or trainee's first legal return. A later
   rally loss does not erase the measured return. Treat an unknown landing
   as unmeasured. Repeat lets and bad feeds without awarding credit.
   The mirrored paddle and ball sweep produced 42 target hits and 79 misses
   at each end with a 125 mm radius, measured on 242 actual trajectories.
   Both builds passed 1,326,272 checks, including exact radius, one mm
   outside, unmeasured serve and retry cases. Next, aggregate drills while
   preserving retries and streaks across repeated UI frames.

   ```sh
   g++ -std=c++17 -O2 -ffp-contract=off -Inative native/match/tests/serves.cpp native/{match/src/studio,ball/src/ball,paddle/src/paddle}.cpp -o build/match/serves
   build/match/serves
   ```

4. Repeated presentation polling could count the same attempt every
   frame. PracticeLog now accepts a contiguous sequence of resolved
   attempts from one session. Retries and unknown measurements do not
   change an accuracy streak. Track lateral and depth bias in integer
   millimetres over measured shots. Save the log with the checkpoint.
   GCC and Wasm passed 1,326,671 checks, rejected 60 repeat submissions
   for each of six outcomes and restored an alternative fifth attempt.
   The physical sweep counted all 242 distinct serves once with zero
   accumulated lateral bias at either end. Next, verify a target locked at
   launch against complete engine-generated service traces.

5. Setting a target only after impact permitted retroactive changes.
   Use PracticeLog::arm(rules, target) before launch. The first valid
   choice stays locked until record(rules.lastRally()) accepts a matching
   decision. Invalid attempts cannot displace a pending target.
   The integrated practice_live.cpp fixture observed the actual physical
   events from four matches with engine e7eff58 and AI 84634f1. All 132
   serves retained their targets despite attempted retargeting at contact.
   Both native and Wasm measured 132 placements, 126 on target. This is a
   scripted calibration result, not an estimate of human success rates.
   The independent practice sessions left all competition scores alone.
   The release with the visual peers listed above passed all 156 tests,
   keyboard scoring and engine replay. QA probed 13 headers. Both standalone
   suites passed 1,326,684 checks. Next, inspect noisy duplicate contacts
   in actual drill traces and verify target stability under checkpoint seeks.

   ```sh
   g++ -std=c++17 -O2 -ffp-contract=off -Inative native/match/tests/practice_live.cpp native/*/src/*.cpp -o build/match/practice-live
   build/match/practice-live
   ```

The practice API is native and opt-in. The app shell needs to select a
practice mode and supply targets before players can access it through UI.

## Native competition report

1. The match keeps only the current game and the most recent decision.
   Starting a game clears the previous points. Report<7> in report.hpp
   now retains each game's line and overall totals, indexed by player
   identity. Select a larger capacity for longer formats. Keep the
   report alongside the engine checkpoint and call record(rules) after
   a committed rally. No changes to the v1 packet or physics state.
   Native and Wasm tests checked 12 game lines against all 132 points
   from four actual engine matches, with no double counts from polling
   every tick. Both standalone suites passed 1,327,003 checks, including
   swapped ends, an unsupported format and a missing decision.
   Integration used engine 017e181, AI b0991fd, ball 0dbbb40, paddle
   4bb2915 and biomechanics 6b0e1d7. Next, separate service from receive
   points and check service lets and faults.

2. The server at the award can differ from the one who served.
   Track service and receive wins from the opening identity. Separate
   service faults from first warnings, lets and through-net returns.
   Comparison with independent serve and point events gave 66 service
   wins and 66 receiving wins across four matches in both builds.
   This no-swing control saw only player B win. Both suites passed
   1,327,043 checks. Next, exercise live swings and match-point saves.

3. Counting announcements would spend another opportunity after every
   let. Use the same pressure calculation as the umpire and charge one
   opportunity per actual point. The 1,024-match oracle checked each
   player's chances, saves and conversions at all 64,310 points, with
   2,171,773 checks per target. Timed swings in competition.cpp yielded
   58 games in 16 engine matches, including two wins for A, 67 saved game
   points and 15 saved match points. Native and Wasm traces agreed across
   984,368 ticks. Next, distinguish physical contacts from actual strokes
   and completed returns when selecting a longest exchange.

4. Counting paddle events overstates strokes. There were 3,607 physical
   contacts on scoring attempts but only 3,474 accepted strokes and
   1,257 successful returns across those same 16 matches. Store both
   counts and the earliest longest exchange by legal returns, excluding
   failed serves and lets. The longest in the sample had four returns.
   Corrected the fixture's expected player after manually tracing the
   service change and a final return fault. Both builds passed 2,171,838
   standalone checks. Next, compare complete game lines and scoring runs
   with actual app release packets and the career scorecard.

5. Final scores obscure consecutive scoring runs. Report the current
   and best runs, preserving them across lets and clearing the current
   run at the next game. A forked checkpoint changed the next scorer
   without retaining the discarded run. The release fixture passed
   all 16 matches through the app decoder and career capture function.
   The 58 game lines and both players' longest runs matched the native
   report across 1,116 points. Standalone tests passed 2,171,945 checks
   on each target. The integrated app passed 169 tests, zero peak error
   across 2,400 parity frames, keyboard scores 0–1 then 0–2, desktop and
   mobile entry checks. The report is an optional native observer. The
   browser comparison uses existing release events and adds no UI or ABI.
   Next, make missed updates distinguishable from repeated polls.

   Reproduce from an integrated checkout with the peer modules from
   step 1, career, and the release decoder present.

   ```sh
   mkdir -p build/match
   g++ -std=c++17 -O2 -ffp-contract=off -Inative native/match/tests/competition.cpp native/*/src/*.cpp -o build/match/competition
   build/match/competition > build/match/competition.txt
   npm run release
   node native/match/tests/report.mjs < build/match/competition.txt
   ```

6. A false return from record() conflated ordinary frame polls with
   gaps. poll() now distinguishes unchanged observations, new decisions,
   incompatible sessions, earlier attempts, gaps and conflicting scores.
   It cannot identify all divergent branches with identical decision keys.
   Restore both objects on seeks. The fixture double-polled every one of
   984,368 ticks in both builds, with 1,116 scored points retained.
   Independent replay forks left counters unchanged on rejection.
   Native and Wasm passed 2,171,967 checks and all 58 release game lines
   still matched. Next, compare the native report with the UI statistics
   consumer on the same point stream.

7. A longest rally by successful returns can differ from one by
   accepted strokes. Added mostStrokes separately and tested a tied
   exchange with an extra final miss. Each target passed 2,171,981
   checks. UI 7c77a6b agreed on all game lines, point totals, services
   and service wins. Its raw paddle count exceeded the accepted shot
   maximum by one for seeds 3, 5, 7, 8, 10 and 14. The release fixture
   lists these differences when UI statistics are present. Changes to
   the HUD belong to department 19. Next, check if the existing event
   stream can reproduce the official shot count without an ABI change.

8. Alternating strikers alone still overcounted 96 exchanges on the
   earlier peer set. Of those, 77 were ruled bad returns and 19 were
   obstructions. Requiring both service bounces and a destination
   bounce before each further shot matched all 1,116 rulings in that
   sample. report.mjs now verifies per-point shot counts via the public
   decoder against native output. The match remains authoritative.
   After synchronizing to 0b0176b, a second local integration with
   engine a7753ba and AI 32eb579 passed 16 matches, 63 games and all
   1,210 point comparisons. Both native and Wasm agreed on 3,571
   strokes and 1,326 completed returns. The HUD overcounted only seeds
   4 and 11 in this newer sample. No changes were made to UI.
   Next, exercise actual toss observations, deuce and interruptions
   against complete matches, including decisions after a replay seek.

## Officiating and replay verification

1. The service ruling exposed only its first fault. reviewToss now
   reports every observed issue and feeds the same primary decision
   into Match. First doubtful observations can warn only without any
   definite fault. Exhaustive tests covered 1,024 permutations. Both
   builds passed 2,181,197 checks. The new officiating.cpp fixture
   completed 16 matches with engine a7753ba and AI 32eb579 on 0b0176b.
   All 1,210 serves had a 239 mm measured rise, downward pre-contact
   velocity and a legal landing. Palm, visibility and arm observations
   are still supplied by the engine's scripted release. This evidence
   cannot establish their visual compliance. Next, replay actual
   release-to-impact frames to distinguish the measured toss from
   a post-strike sample.

2. The ball state on the strike frame already includes the impact.
   serviceEvidence validates release and strike events, skips the
   outgoing impulse when measuring descent, supports either camera
   orientation, and refuses an expired release. In 116,160 exact replay
   samples, all 1,210 peak measurements were within 1 mm of the official
   toss rise and every last pre-impact vertical speed was negative.
   Both builds passed 2,181,208 checks. Next, commit interruptions
   atomically to the match, score and umpire event buffer and verify
   continuation from live engine checkpoints.

3. Interrupting the CPU toss in seed 1 at tick 173 reproduced a stall.
   The command at tick 355 was lost with 58 recovery ticks left, and
   play never resumed through tick 120,000. Publish the v1 dead-ball
   phase (point) while the engine holds a singles let or warning.
   The sole ruling event is still Kind::let. No point, service change
   or game event occurs. The engine returns to ready at recovery end.
   interruptPlay atomically issues an interruption or unready-receiver
   ruling and refuses stale scores, illegal calls and overflow.
   The integration fixture clears transient strokes and toss state and
   applies the engine's one-second recovery. Across four full matches
   both compilers resumed after 20 interventions in five different phases,
   restoring all 20 checkpoints and completing 351 scored rallies.
   Standalone checks passed 2,181,221 times on each target. Next, verify
   natural let handling via physical tape clips and test failed net serves.

4. A let clip previously highlighted the service stroke even with a
   retained net touch. Prefer the last actual net contact for net lets
   and net-related service faults. Starting from real serves, a fixture
   varied the final approach velocity and height in 72 controlled cases
   across both ends. The ordinary solver and engine classified 68
   net-affected service decisions, including 50 lets and 18 faults.
   Every let retried under the same server, including the CPU. The
   samples differ from the uninterrupted input-only matches, where
   this script produced no net serves. Both targets passed 2,181,227
   checks. Next, trace all points at or beyond deuce and test replay
   restoration on a non-scoring intervention at match point.

5. A 10–10 tie and the following advantage share the service rule but
   need different announcements. levelAtDeuce isolates the tie, pressure
   now returns no pending opportunity after a two-point win, and the
   report tracks tied scores, extended points and games won after deuce.
   The complete-match sample produced 27 tied scores, 54 extended
   points, 44 server changes and 10 two-point finishes. Seeking across
   each decision three times yielded 162 exact score and event checks.
   A separate 112–110 fixture retained the server on 100 interrupted
   match points and recorded 100 saves and one conversion. Both suites
   passed 2,183,587 checks. Next, reject stale same-tick intervention
   data and verify the restored transition at an actual match point.

6. An interruption packet could contain a stale contact or a previous
   point award. Validate raw entries before starting the transaction.
   All 35 live match-point opportunities were branched at release, given
   a let, restored from an engine checkpoint and paused for three seconds
   of synthetic wall time. Every retry retained service, ends and stakes.
   None spent an opportunity or changed the original match. Native and
   Wasm both passed 2,183,590 standalone checks. Next, test replay
   integrity on seek boundaries after a non-input officiating call.

   Reproduce with the live engine, opponent, ball, paddle, biomechanics,
   and match modules. Native fixture interventions are explicit. The v1
   input stream does not contain an umpire-interrupt button. Persist
   external interventions with the world checkpoint or input journal
   before replaying across an affected tick.

   ```sh
   mkdir -p build/match
   g++ -O2 -std=c++17 -ffp-contract=off -Inative native/match/tests/officiating.cpp native/*/src/*.cpp -o build/match/official
   build/match/official
   em++ -O2 -std=c++17 -ffp-contract=off -Inative native/match/tests/officiating.cpp native/*/src/*.cpp -o build/match/official.js
   node build/match/official.js
   ```

7. The engine replays regular commands but cannot infer a later external
   umpire call from those commands. rulingMatches compares the award tick,
   phase, score, server and ordered award events. It accepted all 1,210
   input-only results and rejected all 20 replay attempts that omitted a
   fixture intervention. Verify a decision before presenting an externally
   interrupted highlight. A v1 packet alone cannot prove a particular
   reason. The first expanded test overflowed the WebAssembly stack with
   two large histories. Reusing a single fixture buffer outside the stack
   fixed this and restored exact parity. Both builds passed 2,183,596
   checks. Next, gate highlight selection before any camera plan is made.

8. An in-range interval alone could still be offered for a missing
   intervention. selectVerified now verifies the exact decision before
   returning a clip and handles a reset during the read. The fixture
   rejected 20 input-only cuts and accepted their 20 actual award frames.
   The uninterrupted window sweep accepted 3,432 highlights (2,399
   complete and 1,033 partial), skipped 150 expired attempts, kept all
   1,194 neighbouring awards out of pre-roll and verified 3,221 contact
   markers through the camera planner. Native and Wasm produced identical
   output. Both standalone builds passed 2,183,605 checks. Next, automate
   the integrated officiating regressions as dependencies reach main.

## Match integration regression coverage

1. The standard test command only ran the standalone rule oracle.
   rules.test.mjs now compiles the ball-feed and paddle-service fixtures
   when those modules are present. All three cases passed via npm test
   on GCC and Emscripten, including 700 feeds, no invalid trainee wins,
   submillimetre placement checks and 242 mirrored serves. Next, make
   keyboard scoring tests diagnose timing and missing point transitions
   separately under software-rendered full-court load.

2. Manual compilation meant a game could pass the standard command
   without exercising any live officiating scenarios. The same npm test
   path now detects the native engine, ball, paddle and CPU modules and
   compiles the complete officiating fixture. Three tests passed on the
   scoped branch, with the engine case skipped because those peers are
   absent. All four passed in 33.56 seconds in the local integrated app
   with GCC and Emscripten. This overlay used architecture 8815d75,
   engine a7753ba, AI 32eb579, ball 5022c20, paddle d253b64,
   biomechanics f7fce29, UI 8d1b9cd, QA ee58dff and controls 0aa1013.
   Next, compare keyboard release timing and service transitions in the
   same overlay with the original main-based overlay.

3. A full desktop game sometimes exceeded the 20-second wall limit.
   A diagnostic run on the prior integrated build reached 0–1 in
   20,659 ms and 0–2 in 19,690 ms. Another run advanced over 1,920
   ticks without a second award. The keyboard fixture now checks the
   rendered canvas, departure from ready within 240 ticks, an award by
   1,920 ticks and separate wall-clock deadlines. It logs release age
   without changing inputs. On the step 2 integration, single Space
   presses produced points in 580 and 584 ticks (20,636 and 15,003 ms).
   Both releases arrived at 1 ms. The 960×540 Chromium captures showed
   0–1 then 0–2, the Player 2 award and the service dot moving from
   player 1 to player 2. This does not establish consistent timing on
   other devices. Next, test the published Wasm decoder and career card
   via the standard release-enabled test path.

4. Native results alone could miss a decoder, career or HUD regression.
   With QA_RELEASE=1, npm test now exercises the actual compiled module
   and checks every completed line via the app decoder and career
   scorecard against the native trace. The JSON summary on the step 2
   build showed 16 matches, 60 games and 1,191 points with complete score
   and service agreement. Four HUD maxima (seeds 2, 4, 6 and 11) still
   counted an extra shot. This remains visible in the test log as a
   separate consumer diagnostic. Next, run the same automatic comparisons
   across verified replay clips and broadcast timing.

5. The first automated broadcast pass failed with EAGAIN while
   reading thousands of cut records via a child-process pipe. Both
   consumers now await complete streams. The release decoder and camera
   command passed together in 14.87 seconds. Camera verification
   accepted 3,153 actual markers over 3,369 highlights, with zero
   adjacent awards carried into the clips and 156 expired attempts.
   Next, prevent missing game modules from yielding a misleading
   success under explicit release verification.

6. QA_RELEASE=1 previously skipped both release checks when run in a
   calibration checkout. Explicit requests now identify missing engine
   and AI modules. The negative control failed twice as expected with
   both header names. The ordinary command on that checkout passed all
   three available checks. The local integrated release passed 410 tests
   with one unrelated skip, including the new match checks. Next, test
   representative lateral and depth changes immediately before release
   to detect position-dependent service faults.

   ```sh
   npm test -- native/match/tests/rules.test.mjs
   npm run release
   QA_RELEASE=1 npm test -- native/match/tests/rules.test.mjs
   node native/match/tests/keyboard.mjs
   ```

   The first command runs the checks supported by the installed peers.
   The last two need an integrated game with the native engine, opponent,
   movement, ball, paddle, broadcast, app decoder and career modules.
   Keyboard verification additionally uses UI, controls, and Chromium.

7. A stationary service trace missed wide and deep setup failures.
   service_motion.cpp reuses 63 real movement prefixes, then tests
   lateral and depth aim, spin and power. The step 2 peers produced
   1,966 playable serves including all 378 neutral controls, 216 missed
   tosses without racket contact, 1,110 misses of the server's half
   and 110 misses of the receiver's half. Eight faults touched the net.
   Every fault awarded the receiver exactly one point. GCC and Wasm
   agreed. These intentionally extreme movements are a stress test,
   not an estimate of player success. Next, distinguish repeated
   poses from new movement conditions in recorded replays.

   ```sh
   mkdir -p build/match
   g++ -std=c++17 -O2 -ffp-contract=off -Inative native/match/tests/service_motion.cpp native/*/src/*.cpp -o build/match/motion
   build/match/motion
   ```

8. A score-only sweep could miss history that reused an earlier approach
   pose. Keep the original movement prefix and branch only the subsequent
   serve inputs. For all 1,436 decisions both builds reproduced the
   ruling and restored the exact server X and Z and pre-launch phase.
   All 1,220 struck faults yielded measured descending toss evidence.
   All 216 missed tosses correctly yielded no strike review. Next,
   evaluate service-footage availability at late return and replay-window
   boundaries without reconstructing missing contact data.

## Service and first return analysis on main a079f7d

1. The report could count a serve win but could not tell an untouched ball from an accepted return strike which then failed. A preliminary live sweep found CPU strikes on all 288 short tap returns with zero successful landings. Added opening classifications and receiver-indexed counts to the read-only match report. Sanctions, lets and interrupted attempts cannot create missed returns. Both serving orders, through-net shots before and after the service landing, an interruption and a subsequent server win passed the match test entry and 2,183,735 checks each under GCC ASan/UBSan and Emscripten. Next, exercise those classifications directly against the engine.

2. The preliminary test had no failure breakdown. Added `native/match/tests/returns.cpp`, a deterministic probe of the live engine with a single serve and no other player A input. Build with `c++ -std=c++17 -O2 -ffp-contract=off -Inative native/match/tests/returns.cpp native/*/src/*.cpp -o build/returns`. Native and Emscripten matched byte for byte. Across 54 input profiles and 32 even seeds, 733 returns landed, 995 failed and no opening was a service fault. The 288 short taps (ArrowDown, 0 ms, all aim and spin choices) produced 208 failures on the receiver's half without net contact and 80 with net contact. All 32 straight short taps without spin hit the receiver's own half. Neutral centre taps produced 19 correct returns in 32 trials. These rates diagnose the current opponent and physics. They are not scoring requirements. Next, inspect the return contact and verify the marker sequence from retained replay frames.

3. A raw net event can follow a decisive bounce in the same tick. On seed 0 the neutral-spin short tap hit the CPU half 27 mm before the net at tick 382, followed by a net event. The ruling ended at the bounce. The previous “without net contact” count refers to live net contacts only. Added `failedReturnEvidence` with exact receiver strike and award reads, reporting ball velocity at the end of the strike tick and contact height above the table. Native/Wasm re-read 995 failed returns identically. 18 contained post-bounce net events, 15 in the short tap group. The 288 short taps averaged 87.7 ticks from bounce to strike, 154.2 mm contact height and +0.354 m/s vertical velocity. All truncated start/end windows were rejected. Next, reject unrelated frames with the correct tick but a different match context.

4. Reproduced an invalid service review by returning the right release event at the right tick with one extra point on the scoreboard. The previous check accepted it. Both evidence paths now require the recorded games, points, server and rally phase, or the complete terminal award for a deciding stroke. The release and strike corruption tests passed through Vitest, including the live interruption and deuce fixture. All 995 failed-return reviews rejected another game's strike under native and Wasm. Next, verify the input assumptions through the actual control sampler, release and application decoder.

5. The first keyboard-to-release differential run failed on seed 4, ArrowDown with Q at full power. A later paddle event at tick 432 had replaced the actual receive at 320 and its bounce at 394. Store the first return's accepted strike, first legal landing and live net flag independently of later contacts. After `npm run release`, pipe `build/returns --trace | node native/match/tests/returns.mjs`. All 1,728 real PlayerInput and commandFor profiles matched native inputs, markers and awards in the WebAssembly release. All 288 short taps won and all 288 involved CPU strikes. GCC sanitizers and Emscripten each passed 2,183,741 checks. Next, confirm score transitions and winner banners with physical keyboard events in the rendered game.

6. The original Chromium check did not aim short or verify the actual announced winner. Added `node native/match/tests/keyboard.mjs --short` with held ArrowDown during both Space presses. Compare the delta of both scores, the winner announcement and the serving indicator. I inspected 960×540 captures on the release built with these changes. Player 1 won 1–0 and 2–0 after 440 and 444 elapsed ticks respectively, with service moving to Player 2. Baseline control runs with Space alone on 1869162 produced 0–1 and 0–2. In an isolated native comparison on this same match code, replacing only the opponent with 5e761b6 changed legal short returns from 0/288 to 288/288. Adding engine e78884f, ball 2ffe2fc, paddle e3cf237 and movement a4c6e34 gave 254/288. There were zero service faults in either comparison. These prospective combinations are local diagnostics, not claims about merged main. Next, automate the release comparison without locking in a particular opponent win rate.

7. A standalone shell pipeline was easy to omit from release verification. Connected the three controls modules, actual release decoder and native receiving trace to `QA_RELEASE=1 npm test`. The targeted test passed in a 14.44-second Vitest run, checking 1,728 distinct cases and one award per attempt. No fixed AI success percentage is required. A separate 33-point browser run with architecture 8815d75, UI 8d1b9cd and controls 0aa1013 finished 0–3. The result dialog visibly showed Player 2 wins, games 0–3 and points 0–11. The last 0–10 was labelled Game point in this default exhibition because the host passes no bestOf. The final diagnostic's accessibility query for the background board failed once the modal opened. Next, compare the final dialog directly, and track the missing exhibition match-point label with the UI owner.

## Umpire calls and the scoreboard

1. A stored rally at 10–0 could not distinguish a one-game match from the first game of a longer match without a separate live world. Store bestOf and produce an archived cue via the same call logic as live play. Unknown and even formats cannot produce an archived call. Checked every score, serving gesture, towel opportunity, hand signal and game or match point in the existing 1,024-match oracle. Both GCC with sanitizers and Emscripten passed 2,548,931 checks, and the targeted Vitest entry passed. Next, check the cue against inconsistent score changes in a damaged or mixed recording.

2. A let carrying an extra point still yielded an umpire gesture. Reproduced this with a failing assertion. Reject inconsistent point, game, match and serving changes by sharing the live game-winning and rotation predicates. Eleven deliberately altered records now fail closed. Native sanitizers and Emscripten each passed 2,549,015 checks. Both targeted Vitest checks including actual interruption and deuce playback passed. Next, compare every stored call with the publicly decoded release packet across complete matches.

3. Completed scorecards could agree while a service signal, deuce or match point was wrong mid-game. The competition fixture now exports every archived cue and compares it against independent release packet calculations. `QA_RELEASE=1` decoder verification passed 1,191 points, 590 service signals, 45 tied deuce announcements and 40 match-point announcements across 16 matches. This seed set had no lets. Next, cover service net lets explicitly, including retries.

4. Existing net probes varied a ball checkpoint. An exploratory sweep of 8,154 command sequences found 31 lets from ordinary retreat-and-serve inputs. A narrower reproducible fixture, `native/match/tests/net_retries.cpp`, exercises 864 sequences without editing ball or player state. Native and Emscripten traces matched for 31 lets, 40 net faults and 31 repeated services. Exact release, strike, cue, award and 240 silent recovery ticks are checked before the next toss. For example seed 0, retreat 60 ticks then tap a short topspin service, net at tick 288, let at 361, new toss at 602. Next, verify these cases against controls, Wasm and the app decoder.

5. The native net matrix still bypassed the actual controls. Added a release-side keyboard comparison. Compile `c++ -std=c++17 -O2 -ffp-contract=off -Inative native/match/tests/net_retries.cpp native/*/src/*.cpp -o build/net-retries` and run `build/net-retries | node native/match/tests/net_retries.mjs` after release. Time Space and S with each real aim and spin binding, check all decisions via the app decoder, then tap Space again. All 31 let and 40 fault recoveries matched, with 17,040 silent ticks, unchanged service and 71 new tosses. The optional fixture explicitly flags a calibration where it cannot find both outcomes. Next, compare the configured scoreboard's actual pressure labels and accessible score with native umpire calls.

6. Native announcements alone could not expose the exhibition HUD's missing match-point labels. When UI score helpers are available, the decoder test now checks the game number, pressure label, spoken points, winner and server, and reports how many labels depend on supplying the format. All 1,191 configured labels agreed with the native record. Omitting bestOf changed all 40 match-point labels. The targeted release decoder test passed. Next, verify the final result and match statistics modal from real keyboard play.

7. The incoming engine e78884f can reposition the server after a one-tick serve request. The motion test wrongly expected a toss on that same tick. It now requires a quiet, scoreless setup, then one real release and a verified ruling or legal landing. All 3,402 requests completed with both the merged engine and a local candidate combination (engine e78884f, ball 2ffe2fc, paddle e3cf237, movement 247f821, AI 5e761b6). Main produced 1,966 playable serves, no waits. The candidate produced 3,284 playable serves and 118 faults, with 2,592 delayed releases up to 346 ticks. All 378 stationary setups remained legal. Next, apply the same observation to the net matrix and retest its calibration.

8. The first net matrix treated the incoming engine's setup interval as a finished attempt. Wait for the issued serve and any second setup, then export every flight to the release comparison. Main preserved 31 lets, 40 faults and all 17,040 quiet ticks. On the same incoming combination all 864 serves required planting and none touched the net. The decoder verified every actual launch and receiver landing. That build prints a coverage warning, and the physical net perturbation fixture remains mandatory within the live tests. The candidate passed all seven match release tests. No claim of natural net coverage is made for that calibration. Next, finish the long keyboard match and inspect the visible result and statistics.

9. The original browser investigation looked for an inaccessible background score row once the modal opened. Added `node native/match/tests/browser_match.mjs` for full exhibition play. On the 4e87200 release, all 33 points across three games matched their banner, point count, declared game and service rotation. I inspected the actual 640×360 final and stats dialogs. Player 2 won 3–0, with 11–0 in each game, 16/16 points won on serve versus 0/17. No Space was dropped. One stakes label differed at tick 26,843, Game point instead of Match point, consistent with the format test above. Use `--strict-labels` to make this a hard failure while UI and architecture address the omitted exhibition format. Next, repeat release and keyboard checks after synchronizing with the next integrated main.

10. A deliberately corrupted first point claimed a change of ends and induced a towel signal. Shared the live deciding-game switch check with replay validation. Validate the stored near end and distinguish the let introducing expedite from ordinary scoreless calls. Both starting ends, the first player to five and an expedite return limit passed. GCC ASan/UBSan and Emscripten each passed 2,549,096 assertions, plus the targeted 1,024-match and live officiating Vitest checks. Next, verify the combined release on the new merged head.

## Long matches and retained score history

1. Concurrent release checks on 956c56e and a2b1608 produced Vite WebSocket port conflicts even with HMR off. Reproduced three conflicts by running the score, service and movement checks together. Shared a Vite loader without a port, WebSocket or file watcher across those readers and broadcast. On a2b1608 the repeated parallel comparison completed without WebSocket diagnostics, with the same 1,004 score calls, 1,728 services and 864 movement prefixes. The broadcast Vitest release check also passed. Next, turn the manual 128-seed score comparison into a reproducible native and release test.

2. The original long run required editing a one-off source copy and had no guard against truncated input. Both competition.cpp and report.mjs accept `--stress` to require all 128 seeds. Build with `c++ -std=c++17 -O2 -ffp-contract=off -Inative native/match/tests/competition.cpp native/*/src/*.cpp -o build/competition`, then use `build/competition --stress | node native/match/tests/report.mjs --stress --json`. Reproduced the original native trace byte for byte. The release agreed on 6,609,345 ticks, 424 games including 45 extended and 5 deciding games, and all 7,394 labels when the match format was supplied. A 16-seed trace was rejected in stress mode. Next, exercise nonsequential replay queries across those score boundaries.

3. The standard packet checks stopped before long matches could roll over multiple replay windows. Added an optional `--history` flag on report.mjs. A fixed ring retains full live packets for the eight-second engine window. Compare the decision, preceding tick, recovery offset, oldest retained sample and decision again. Verify match reset and rejection of expired frames. With `--history --stress`, all 38,578 retained lookups across 128 resets and 296 game transitions matched, and 7,437 expired samples were rejected. The shorter 16-seed test checked 5,236 retained samples. Next, trace how 24,623 physical contacts became 23,746 approved strokes and identify which affected the longest rally display.

### Long match audit 4 — diagnose raw-shot discrepancies

Counted 24,623 paddle events against 23,746 approved strokes over the 128-match stress run. Added sparse native records for points with a gap and checked each seed, tick, event and stroke total from release packets. The 877 extra contacts fell on 868 points ending in bad return (571 additional contacts), obstruction (303) or no return (3). Of the 30 UI maxima above the official longest rally, the first raw maximum ended in obstruction 23 times and bad return seven times. This is the ruling on the point, not attribution of a fault to each contact. Next check which excess events actually coincide with the award and which can be reconstructed from retained history.

5. Sorting extra contacts by the final ruling hid repeat touches well before a point ended. A native record now marks the exact physical batches where contact totals diverge. Compare each with the app decoder and re-read the full corresponding packets at award time. All 877 fit in the eight-second release window and agreed. 818 were on the award tick and 59 earlier, at most 611 ticks before the call. Seed 121 at tick 30,676 included three excluded contacts (30,430, 30,461 and 30,676) and three approved strikes. A last-event-only filter cannot recover the official count. Total successful replay comparisons reached 39,455. Next, put the history gate into the release suite and expose the longer run without manual compilation.

6. Previously QA_RELEASE only checked the final scorecard and call totals. Its competition test now requires retained and expired samples, intervening game boundaries, exclusion totals, and resets. After building release, run `QA_RELEASE=1 npm test -- native/match/tests/rules.test.mjs -t 'release decoder'` (16 matches, passed in 9.22 seconds here). Set `MATCH_STRESS=1` as well for the 128-match run, passed in 32.33 seconds here. These are opt-in release checks, separate from ordinary CI with no built Wasm. Next, test whether archived replay selection can accidentally combine valid records from different scoring branches.

## Review across interrupted score histories

1. A saved point with an extra point on its starting scoreboard still matched an authentic concluding engine frame. Require the existing umpire transition check on formatted singles replays before accepting their clips or terminal packets. The probe changed from accepted to rejected for both paths. Tested both opening servers, preserved unformatted historical clips without issuing a match-point call, and passed 2,549,118 checks over 1,024 matches. Next, test adjacent but individually valid awards from diverging histories.

2. Reproduced adjacent attempt IDs and matching seed with different first-point winners. Both directions of isolated clip selection and the recent-rallies index had accepted the pair. Share an adjacency check for points, games, match format, service and end changes. The three probes now reject the splice. Genuine replacement after a rewind, a net let, between-point expedite and the next game still pass. GCC passed 2,549,224 checks. Next, check whether an omitted receiving bounce can survive return review.

3. Removing the receiver-side service bounce from a completed return passed the prior optional-marker comparisons. Validate service, net and first-return markers against counters and require the landing before an approved receive. The original reproduction and eight further inconsistent edits were rejected. Interruption on a netted return and an unserved training feed remained reviewable. GCC passed 2,549,254 checks. Next, exercise same-tick outcomes reached through different score histories.

4. Two live state-machine branches converged on the same second point at the same tick, seed, outcome, winner and reason. The cut from one was accepted on the other despite 1–0 versus 0–1 opening scores. Save the release tick, format and opening scoreboard with a clip. All three old paths (identity, focus and finish) rejected the wrong branch and kept the genuine cut. The 1,024-match suite passed 2,549,281 checks. Next, check for foreign events hidden inside otherwise valid replay frames.

5. Authentic strike frames carrying an additional early point, a contact from a prior tick or an impossible side were accepted. Reuse the live physical-contact validator on pre-award samples and on the raw prefix of the decision. All three probes now reject. Native and Emscripten live output agreed on 1,004 reviews (96,384 sampled frames, 239 mm rise), 20 unrecorded interruptions rejected and 285 resumed points. Six extended games finished, 18 service rotations and 24 match-point branches passed. The modified native suite passed 2,549,297 checks. Next, look for incompatible service openers across game breaks and run the index on the entire 128-match test.

6. A locally plausible record could start game two with the previous game's opener. Include the original draw in new replay metadata, share game-opener selection with live competition, and check service rotation including deuce and expedited game transitions. The wrong-server probe changed from accepted to rejected. Both initial servers passed ordinary and expedited game-change tests. GCC ASan/UBSan and Emscripten passed 2,549,597 assertions each. The 128-match native/release run now indexes every award and checks each saved decision and adjacent cut against the live scoreboard. It passed in 37.69 seconds with all 7,394 points. Next, run the full release, camera and keyboard checks at the exact branch head.

## Service and third-stroke timing

1. The activation check at tick 395 counts any paddle event, and the service matrix stops at the first receive. Added replies.cpp to follow each command through the native award and compare physical contact, approved strike and correct return. The ten timings produced 640 decisions on cab7a2b and on a scratch combination (9ee00e6 engine, ef94017 ball, fd6fb2f paddle, 3ec2936 opponent). At 395, 64/64 versus 39/64 struck, but 29 versus 32 landed. The combination's 25 misses were legitimate NoReturn decisions. Next, explain the three approved strokes without post-command contacts at tick 450 on the base build.

2. At a requested swing of 450, the base had three approved third strokes with zero later blade events. Track the first tick on which authoritative stroke count reaches three, require a Player A contact after the legal receive, and add idle controls. At 450, all three occurred earlier on the base. The candidate produced 34 approved strokes split 2 before and 32 on or after input. Idle controls had three contacts per 64 seeds on both, none landing correctly. This is a timing split, not evidence of intent. Next, compare each seed directly with its no-input control and test which trajectories actually diverge.

3. Comparing aggregate counts did not prove that the early contacts matched idle play. Store each idle reply tick and end-of-tick velocity and compare all 640 triggered runs to the same seed. Each earlier contact agreed exactly. At tick 395 the base added 61 strikes and changed 3, whereas the combination added 36 and changed 3. At 450 the three base contacts were identical to idle. Next, verify the same service, receive, reply and decision timeline through release Wasm.

4. The native probe did not exercise the application decoder. Add --trace and replies.mjs for the exact neutral command sequence, service, receive, server reply and final point. The 704-case base matched 413,474 release ticks (451 struck and 200 landed). The integration candidate matched 411,180 ticks (417 struck and 168 landed). Deliberately deleting one stroke marker from the native trace passed and reduced the observed count by one. Next, check for missing markers as well as falsely added contacts.

5. The verifier used to skip any marker whose tick was zero. Reconstruct all eight opening markers directly from ordered release events, including repeats, net contacts and dead balls. After correcting an initial misclassification of the receiving player, both original 704-case traces passed. Removing the idle paddle event on seed 4 now fails specifically at tick 418. Next, compare the same response windows on a genuine keyboard short tap as well as the neutral engine command.

6. The neutral command cannot reproduce the short service depth or its later receive window. Drive the release with the actual ArrowDown and Space sampler and compare those records to a native short tap. All 1,408 inputs per build matched (858,035 ticks on base and 833,537 on the candidate). On the base the short replies triggered at 440 all landed. On the candidate no tested short reply landed, and five at 440 made contact before any return bounce. Next, investigate those five awards and extend the measured window beyond tick 450.

7. The candidate's first short-serve return arrived at 455–467, beyond the original sweep. Extend the short series through 540 and compare native obstruction findings with release contact and score. Both builds completed 1,984 cases. Five candidate awards at trigger 440 were pre-bounce obstructions (seeds 34, 80, 94, 112, 120). Across 19 non-idle timings × 64 seeds, 361 short replies landed on cab7a2b versus one on the combination. The latter had 256/256 approved contacts at triggers 460–490, none landing. Next, distinguish net, wrong-court and missed-table returns on these points.

8. Classify landed replies and all failed strikes by the native ruling, with precedence to a live net contact. The 256 candidate replies at triggers 460–490 were 84 net-involved returns and 172 wrong-court landings. Across 1,216 non-idle short tests, the combination had 543 approved strokes (1 landed, 97 net-involved, 371 own side, 74 missed the table), 668 missed attempts and five obstructions. The base had 595 strokes (361 landed, 86 net-involved, 27 own side, 121 missed the table). The full 1,984 cases per build passed release event checks. Next, make the timing comparison reproducible in release QA without adding new AI success thresholds.

9. Manual comparisons could omit a command row or aggregate counters incorrectly. Release QA now requires 31 distinct profile/timing rows, 1,984 adjudicated awards, all expected contact markers, and matching obstruction, receive, stroke and landing counts, without locking a performance rate into AI behavior. `QA_RELEASE=1 npm test -- native/match/tests/rules.test.mjs -t 'third strokes'` passed on cab7a2b with the new test in 11.61 seconds. To inspect every outcome, compile `c++ -std=c++17 -O2 -ffp-contract=off -Inative native/match/tests/replies.cpp native/*/src/*.cpp -o build/replies` and run `build/replies` or `build/replies --trace | node native/match/tests/replies.mjs` after a release build. Next, isolate which unmerged inputs changed reply success and retest on integrated main.

10. The .55 neutral trigger was a timing diagnostic and did not represent any concrete key. Added paired `build/replies --keyboard | node native/match/tests/replies.mjs --keyboard` coverage for J, K, U, L and I. Each tap releases with neutral aim after ArrowDown and Space. Compare 17 swing times from 380 through 540 and one idle control per profile over 64 seeds. All markers and decisions agreed over 3,872,695 base ticks and 3,418,401 candidate ticks. Excluding idle commands, 1,550/5,440 replies landed on the base versus 4/5,440 on the combination. Independent native isolation of the fixed neutral input gave 361/1,216 on base, 335 with engine only, 361 with paddle and ball, 2 with opponent only and 1 with engine and opponent. These sampled timings isolate a potential playability issue. They are not general win probabilities. Next verify the integrated release after the review checkpoint.

11. The ordinary diagnostic could not check whether a single binding was misreported. Run the five-key comparison as well under `QA_RELEASE=1 MATCH_STRESS=1 npm test -- native/match/tests/rules.test.mjs -t 'third strokes'`. Validate each of the 90 timing rows and all five non-idle landing totals. On the 5fbdeeb integrated build both matrices passed in 46.06 seconds. The short taps landed 323 drives, 312 loops, 301 blocks, 244 pushes and 330 smashes over 1,088 attempts per binding. Next, repeat against 8c8f392 and the exact submitted head. The four unrelated character arm-separation tests already fail on those integrated sources before this test-only change.
