# 01 · Core engine

## Cycle 1 — timekeeping

A rounded nanosecond step drifts at 240 Hz. Clock uses exact rational accumulation,
preserves fractional progress across pauses, and limits work per frame. Callers
get explicit dropped time in whole steps. Tick IDs remain consecutive.

GCC 14.2 and Emscripten 4.0.23 under Node 24 both passed tests/engine/clock.cpp.
Ten render cadences from 24 to 360 Hz each produced exactly 144,000 ticks over
600 simulated seconds at 240 Hz. A one-second stall with a 16-step cap reported
224 dropped steps. Pause, invalid restore, rejected callbacks and uint64 limits
also passed. The checkout had only README.md at kickoff. Next, bind versioned
state and tick input to the architecture contract and verify the app path.

## Cycle 2 — contracts and replay

Synced the architecture baseline 103eb86. Implemented tt::engine::reset and
step, typed system ordering, validated transactional snapshots and events,
shortest-arc rotation sampling, pause-aware checkpoint restore and a bounded
tick history. Seed parity chooses the initial end pending a rules adapter.
The default step advances time only until gameplay systems are connected.
Composition uses Simulation(seed, Systems{intent, pose, contact, rules}).
Adapters operate only on candidate state. Commands are sanitized once per
tick. Publish callbacks consume events synchronously and must not reenter
the simulation. Save between frames for a complete checkpoint.

Run `bash tests/engine/run.sh` with emsdk active or add `--native` for host
only. GCC 14.2 and Emscripten 4.0.10 passed 10,000 history writes, invalid
event and state rollback, interpolation, and a 240-command replay at 120 Hz
after capture at 60 Hz. The replay ended at tick 480 with 25 fixture events.
The C++20 tests also build against the C++17 baseline. CMake native and
`npm run release` passed. Node loaded dist/wasm/studio.mjs and returned 240
from _tt_hz. The baseline page only displays toolchain information. Next,
expose validated WASM state access and test the actual release artifact.

## Cycle 3 — real input and WASM boundary

The contract-only build advanced time without movement. Added per-world
component storage to checkpoints and optional compile-time adapters for
biomechanics and the opponent. Use one reset/step game per WASM instance,
or independent Simulation instances on the host. Two pointer-free exports
report state version and compiled features (movement bit 0, AI bit 1).
Architecture owns packet serialization and frame dispatch.

Native, Emscripten tests and npm run release passed on this branch.
The seed bridge lacks reset and step. In a separate local integration tree
using architecture b4e87b4, biomechanics 3c35b68 and AI b785ecc, the same
engine passed CMake, release, node tests/engine/release.mjs and
npm run test:entry. Two reset runs produced 1,201 identical packets including
nonfinite input probes. Near-side X moved 1.244438 m over 120 ticks.
Chromium WebGL2 advanced at 960×540 and 390×844 (ticks 93 and 141). No peer
files are in this diff. Next, compose continuous ball and paddle contacts.

## Cycle 4 — collision ordering

A rally snapshot previously stayed frozen. The engine now orders both
paddle sweeps against the ball solver's first surface hit and delegates the
remaining substep after each response. Features bits 2 and 3 indicate ball
and paddle. A contact sets a split cue on the opposing athlete.

Native and Emscripten fixtures passed with ball 072f9de and paddle afe243d.
Both ends reversed a 40 m/s approach and moved over 90 mm clear of the
blade centre before the tick ended. A net-first case suppressed a later
predicted blade hit. A table bounce emitted exactly once on tick 1. These
fixtures require the corresponding headers and sources. On the engine-only
checkout the runner explicitly reports the unavailable adapter. Release
and entry tests on architecture d04cb65 plus cycle 3 peers passed with
1,201 equal packets and WebGL2 ticks 176/320 at desktop/mobile sizes.
Next, turn serve edges into a measured toss and scored rally via the
match department's rules, which the current release does not trigger.

## Cycle 5 — serve and scoring

The serve edge used to do nothing. Feature bit 4 now selects full rally
orchestration when ball, paddle and match/toss.hpp are present. A service
command latches one scripted release and blade preparation. Ball flight,
paddle response, toss tracking and decisions run in their respective modules.
Open-palm, visibility and free-arm clearance are assumptions for this
scripted serve. Kinematic rise and fall are measured. No rules or collision
coefficients are supplied by the engine.

Native and WASM replay from tick 48 to 480 passed. With architecture d04cb65,
ball 11fd92f, paddle 228ba60, biomechanics e5f0adb, AI c75c326 and match
f63d457, the release packet trace was serve 1, strike 96, bounces 125 and
247, floor and point 407. Peak was 1.259077 m from a 1.02 m release.
Two runs matched, including 1,201 packet comparisons. Native and release
builds passed standalone and integrated. Chromium WebGL2 reached ticks 160
and 276. The seed branch alone cannot exercise peer calls. Next, measure
a keyboard serve and resolve the lack of an active return stroke.

## Cycle 6 — keyboard rally and swing reach

The opponent requested a swing at tick 273 but its grip remained 277 mm
from the incoming line. Added a one-shot stroke target, reach limit,
preparation, forward stroke and recovery. Only the existing paddle solver
can turn that motion into a hit. A low return originally clipped the net.
Height-dependent blade pitch allowed a legal return onto the far half.

Using cycle 5 native peers plus architecture 5757bbf and controls 9ca3274,
native and WASM passed. At power .55 the opponent hit at 290 and bounced
at 384. A human swing edge at 395 returned at 412, bouncing at 495.
The no-swing control produced a point at 535. Native and release builds
also passed standalone. Chromium at desktop/mobile reached 175/427.
Run `node tests/engine/keyboard.mjs` after integrated release to observe
the real entry. Space generated one serve at 145, strikes at 240/442,
three table bounces and one point at 676. This is a headless keyboard
check. Physical controller feel and full character animation remain unverified.
Next, stress long matches and reset stability across the latest peer builds.

## Cycle 7 — match identity and terminal state

In 16 seeded stress matches every match went five games. Scores appeared
under the opposite player after the end change. The service grip also
extended 1.957 m horizontally and the minimum ball centre was −8.9 mm.
Keep local player A at +Z and rotate observations for match court coordinates,
including toss tracking. Plant the server, apply reach constraints, stop the
terminal sample at the floor crossing and hold terminal poses.

With architecture f2385f6, ball c132d71, paddle 8ac7375, biomechanics b5911dd,
AI 4252015, match c0eea4b and controls 9ca3274, GCC and Emscripten agreed on
16 matches, 48 games, 546 points and 354,777 ticks. No stalled or rejected
ticks. Every tick matched the rules scores and server. Peak horizontal
service-side reach was 1.004 m, minimum centre height 20 mm. This seeded
stress input is intentionally unskilled and is not a balance test.

Both builds passed. The integrated release repeated 1,201 packets. Desktop
and mobile reached ticks 176/428. One software-rendered keyboard run timed
out without diagnostics. Added diagnostics, waited for 64 warmup ticks and
used a 480×270 keyboard viewport. Space then triggered one serve at tick 85
and one point at 614. Further keyboard reliability checks are warranted.
Next, exercise replay with full-state comparisons and rollback corrections.

## Cycle 8 — read-only instant replay

The public bridge could only move forward. The bridge now retains the
latest 1,920 ticks plus a preceding checkpoint. Each seek reruns at most
30 commands on a separate state including opponent observations, movement,
stroke and match internals. No replay events are sent back into live play.
Reset invalidates history. The replay is in memory, for the same build only.

C++ callers include engine/replay.hpp and use review(tick, alpha, state, events).
The optional WASM export _tt_engine_replay(tick, alpha) returns a separate
borrowed v1 packet pointer or zero on an invalid tick or alpha. Copy before
the next seek. Alpha 1 selects the requested tick exactly. Other values
blend from its predecessor without blending phases. Events are always
from the requested tick. Dispatch them at most once per replay tick.

Cycle 7 peers and standalone builds passed. Native and WASM exercised 4,097
writes, expiry, oldest sample and reset. Integrated memory was 339,448 bytes
for the replay object. The real release artifact matched all fields of 801
out-of-order packets including events, refused invalid seeks, preserved its
live packet and continued to tick 801. Chromium reached ticks 176/444,
Space produced a serve at 136 and a point at 665. The frontend has not
been changed to request replay. Next, measure worst-case resimulation cost
and improve rollback validation under malformed checkpoints.

## Cycle 9 — replay latency and compiler compatibility

The cycle 8 release repeated up to 30 simulation steps even for adjacent
samples. Added a separate replay cursor. At identical input, 5,000 measured
samples after 1,000 warmups, the median for consecutive seeks fell from
24.65 to 1.98 µs and four-way slow motion from 24.60 to 0.16 µs. Random
seeks remained similar at 26.61 versus 26.70 µs. These are local Node
measurements with cycle 7 peers. Run node tests/engine/latency.mjs after
integrated release. All 4,005 consecutive/repeated samples preserved events,
801 random-access packets matched and reset removed the old cursor.
Chromium entry reached ticks 160/376 and Space went from 117 to point 646.

GitHub job 160522069709 also exposed an aggregate assignment failure in
the engine reset. Explicit Snapshot value initialization passed local GCC
14, Clang 21 and Emscripten 4.0.10 release builds. Check the remote build
before integration. Next, verify updated peer parity and checkpoint safety.

## Cycle 10 — checkpoint integrity and normal test path

GitHub Actions run 51919411057 passed at 6c8228f. Before this change,
npm test on the engine branch reported no tests. It now runs the native
suite when Bash and a C++ compiler are available. The full dual-target
command remains bash tests/engine/run.sh.

A red regression reproduced restoring a custom pipeline's checkpoint into
the built-in match pipeline. Local checkpoints now include system identity
and use state version 3. The external packet stays v1. Reject mismatched
systems, corrupted commands, invalid quaternion lengths, inconsistent
scores, toss phase, stroke ages and pause bounds before modifying a world.
Checkpoints are same-process values only. Do not persist their object bytes.

Integrated against architecture 09a1d75, controls 0dfea3a, ball 239aa0c,
paddle 8a59597, biomechanics 1201df6, AI b71a4e4 and rules 5fd4213.
The 2,400-frame native/WASM parity command logged 25 events and three
points with maximum field delta 0. Replay comparisons and the keyboard
serve passed. Chromium reached ticks 172/424 and Space produced a point
at tick 628. Standalone npm test, release and feature checks passed.
Both targets completed 16 matches, 48 games and 551 points over 355,146
ticks. Next, verify scoring for a pre-bounce hit beyond the end line and
measure directional response across the depth axis.

## Cycle 11 — out or obstruction

GitHub Actions job 160523883649 passed at 879b147. A new red test exposed
an incorrect server point when the receiver hit an unbounced serve beyond
the end line. Route each ordered impact through match::consumeContacts and
use the rules module's FollowA view for absolute court observations. This
requires the current department 08 adapter with View and courtBall when
that module is present. No rules logic is copied into the engine.

Using cycle 10 peers with match c8f9f24, both native and WASM credited
the receiver beyond the line and the server on an over-table obstruction.
They completed the 16-match stress fixture in 356,705 ticks, 48 games
and 553 points. Native versus WASM parity remained exact over 2,400
frames. Replay and Chromium passed at ticks 176/424. A Space-key serve
at 101 ended at 601. For an ambiguous contact, direction currently uses
the tick's incoming velocity. A prior impact in that tick may change it.
Next, preserve the exact incoming segment through multi-impact ticks.

## Cycle 12 — placement depth

At 9d2f01a with fixed power .55 and neutral spin, every aimZ input
from −1 to 1 landed the serve 0.885 m from the net. The controls module
adjusted power, but native inputs alone had no depth effect. Use signed
world Z to vary the prescribed blade speed and grip pitch. No impulses
or ball velocities are synthesized for a return.

Cycle 11 peers passed node tests/engine/depth.mjs. The 45 matched serve
pairs all landed deeper on deep aim, with median separation 0.3443 m.
For a fixed swing edge at tick 395, 18 of 45 pairs landed on both attempts.
All 18 landed deeper, with median separation 0.1868 m. The other 27
pairs include at least one miss and are excluded from that median.
The controls team's own 45-pair test passed with 0.3915 m median separation.
Native and WASM completed 356,000 stress ticks, 547 points, 48 games.
The 2,400-frame parity check had 24 events, three points and zero peak
difference. Replay passed, desktop/mobile reached ticks 176/444 and Space
initiated one serve and one point. Next, inspect the 27 missed return pairs
and preserve the incoming direction through multi-impact ticks.

## Cycle 13 — review 7 grip at tick 568

Reproduced 78.0503 mm near-hand separation, two misses per width, using
engine 9d2f01a on main cf14115 with AI 84634f1, animation f27b800,
characters b2f6355 and broadcast 2d26989. The swing at 547 mirrored the
height of a departing ball behind the far baseline onto the local wrist.
Keep speculative swings near the athlete. Only use an incoming ball's
predicted position if it will still be approaching on the player's half.
The blade centre and local (0, −0.13, 0) metre grip contract are unchanged.

Applying only that change to 9d2f01a preserved impacts 96, 125, 247,
291, 384 and 404 and the point at 571. The unchanged QA_RELEASE=1
tests/qa/view.test.ts found zero misses, maximum under 0.001 mm across
1280×720, 844×390 and 390×844 on both this reproduction and the updated
engine. On the latter trace the point is at 403, before tick 568.
Run node tests/engine/grip-browser.mjs with those peer sources and a
release build for a real WebGL app pass. It supplies the QA inputs,
measures each rightHand bone against the rendered grip and changes no
poses. Chromium measured zero misses in 200 rally samples per width
over 181 rendered frames each. Native and WASM mirror the departing
swing regression for both ends. The peer build passed 16 stress matches
in 353,342 ticks and a keyboard serve at 161 through point 658.

Synced main cf14115. Clean both CMake builds when adding or removing
optional peer headers. A stale incremental build gave a tick 1 packet
length mismatch. Clean native and WASM builds agreed over 2,400 frames
with 12 events, two points and maximum field delta 0 without the AI.
Desktop/mobile reached ticks 176/444 and pause/reset passed. Next, test
whether a surface rebound can create an unpredicted blade hit in one tick.

## Cycle 14 — rebound collision ordering

Actions 51921609081 passed at 2e8ec55. A 30 m/s approach starting 24 mm
from the net reported only one net hit for blade centres 52, 56 and
62 mm from the mesh. The ball was initially moving away from the blade.
Resweep the remaining interval after each surface response, including
initial blade misses. Reuse the surface probe for clear free flight.

Using cycle 13 peers, mirrored tests now report three impacts (net,
paddle, net), two (net, paddle) and one (net) respectively. The 2,400
native and WASM frames agreed exactly, 23 events, three points. Integrated
QA passed with zero misses. Desktop/mobile reached 176/448, Space served
at 161 and a point followed at 693. Next, replace straight-line blade
queries that predict contact up to 1.803 mm before a 40 m/s ball arrives.

## Cycle 15 — match flight and blade trajectories

A 40 m/s straight sweep produced 16 false hits while the flight solver
still measured 0.303 to 1.803 mm of clearance. Feed the uninterrupted
ball segment to paddle::sweepFlight. Reuse the end state on free flight.
If the trajectory meets a table or net first, use the ball solver's free
trajectory only for comparison, then resweep after that contact.

Local integration tree on cf14115 used architecture 1d85306, AI fedc20a,
ball 01b92ed, paddle 4bb2915, movement 710048b, rules 7da7e61, controls
4590d3b, animation da1f829, characters 72cdf5e, broadcast c7b7544 and QA
333b168. All 16 false positives disappeared. New tests compare both sides
of the contact boundary on 74 approaches. The test initially assumed a
stationary blade, but the CPU retreated 0.1875 mm on tick 1. The test
now compares against the final face at the end of each approach.

The eight QA release grip/view tests passed. Native and WASM matched all
2,400 frames, 23 events and three points. WebGL reached 176/448, pause
and reset passed, Space served at 160 and a point followed at 656. Depth
ordering held for 45 serve and 22 return pairs. Next, preserve pre-impact
velocity through the rules handoff instead of using the tick's start.

## Cycle 16 — velocity immediately before the strike

At x = 0.77 m and y = 1 m, both 0.01 and 0.04 m/s initial upward
velocities gave the receiver a point on contact before the serve bounce.
The slower ball had passed its apex before the blade. Capture the selected
paddle's incoming velocity from the ball solver using the elapsed time
since the previous impact. Use this transient value for the existing
rules adapter's trajectory classification. The v1 wire format is unchanged.

The original regression failed on side attribution. The slower ball now
yields obstruction, the faster one bad serve. Mirrored net cases also
validate the sign of the incoming velocity after reversal. On cycle 15
peers both targets completed 348,938 ticks, 541 points, 48 games. Parity
was exact across 2,400 frames and eight QA grip/view tests passed.
Chromium reached 176/448, Space served at 156 and point at 652. Next,
improve return clearance and measure independent shot timing samples.

## Cycle 17 — return clearance and timing

With cycle 15 peers, only 80 of 270 returns landed at swing ticks
385/395/405. The blade pitch reacted to height but ignored contact depth.
Compared 36 combinations of depth and power compensation on this sweep.
Open the face for deeper targets and close it for high power. Clamp the
adjustment. Keep the original locked target, reach and miss conditions.

Run node tests/engine/depth.mjs after integrated release. The same sweep
landed 143/270. The three later releases (415/425/435) still landed zero.
On separate timings 380/390/400/410 and different aim, power and spin,
84/360 rose to 136/360. At tick 395 both shots landed for 26 of 45 pairs
(previously 22). All 26 and 45/45 service pairs moved deeper on deep aim.
These measurements use a single opponent sequence, not a balance study.

QA passed eight checks. The 2,400 packets matched, 26 events and three
points. Desktop/mobile reached 160/432, Space served at 161 and point at
652. Branch npm test passed 155 and skipped one peer test. Next, remove
the observed 0.999 m snap back to ready after the between-point hold.

## Cycle 18 — between-point grip recovery

Run node tests/engine/recovery.mjs after release. In 107 transitions
at 017e181 the paddle snapped over 20 mm 83 times in a single tick,
moving up to 998.85 mm relative to the athlete. The point pause froze
the striking grip, then the ready pose replaced it in one step.

Ease back to the ready grip over the first 600 ms of the existing break.
Use the fraction of the remaining distance to avoid extra checkpoint
fields. No timing changes to scoring or the next serve. On cycle 15 peers
the same 107 transitions had zero jumps at ready, a maximum 10.404 mm
per tick during the pause, and peak rotation 0.112° per tick (previously
9.972°). All 340 sampled replay packets matched. Timings and landing
counts from cycle 17 persisted. Parity, eight integrated QA tests, both
stress runs at 348,136 ticks and WebGL at ticks 160/432 passed. A keyboard
serve ran from 181 through point 670. Branch tests passed 155 with one
peer test skipped. Next, reject inconsistent terminal checkpoints that
can leave a restored active game permanently stopped.

## Cycle 19 — checkpoint phase integrity

Changing a fresh checkpoint to match, game or point bypassed the rules
and could permanently stop the restored game. Motion fields also accepted
invalid values. A native probe accepted nine such mutations. Check
presentation phase against rules state with explicit handling of the
post-point hold and lets. Validate motion drive, step phase, support,
gait, plant, stance, lift, stroke and active swing state on restore.

The same nine probes were rejected. Added corrupt restore cases to
simulation.cpp and checked valid checkpoints at every phase transition
and every 79th tick. Both targets passed 5,993 restores in 348,136 ticks
with cycle 15 peers. The release matched 2,400 packets and passed all
eight joint QA tests. Desktop/mobile reached 160/432. Space generated a
serve at 177 and point at 669. Branch npm test passed 155, skipped one
peer test. A second Chromium run at 5026727 observed zero grip misses
across 218 rally samples per width at 1280, 844 and 390 px. Next, detect
a stale release whose exported adapters disagree with the native tree.

## Cycle 20 — stale WASM detection and integration candidate

The old release probe succeeded with a 29-feature-mask build against a
native source tree that included the opponent (expected mask 31). It
also accepted a calibration-only bridge. Compare the exported feature
mask to the checkout and require reset, step and replay before executing
the usual release checks. The mismatched case now fails immediately.
Clean native and WASM CMake builds after optional headers change. Shared
build invalidation is owned by architecture.

The branch mask 29 and both integrated builds at mask 31 passed. The
latest separate integration checkout used cf14115, ball 0dbbb40,
paddle 4bb2915, movement 267f7b8, animation da1f829, controls 770e57e,
opponent d25878e, match 08d2690, characters c5fde23, broadcast 0035ae8,
architecture 1d85306 and QA 333b168. The only change after eb70eca
is this release probe and evidence. No peer sources are in the PR.

Native and Emscripten passed 6,004 restores, 16 matches, 48 games,
542 points and 350,006 ticks each. All 2,400 parity frames agreed
including 24 events and three points. Eight QA view and grip tests
passed. The largest separation was 1.222 mm (rounded up) at tick 415,
below 20 mm. The QA Chromium contact probe at 640×360 measured less
than 0.001 mm at tick 581. Next, verify a fresh integration tree after
the director's review and measure serving from moved player positions.

## Service cycle 1 — plant before tossing from a moving start

At a7753ba, 61 of 144 neutral serves after footwork failed in a local
integration checkout with cycle 20 peers. Eight never reached the blade.
The ball could be released during a 4.14 m/s run. Latch a single serve
edge and its aim. Ask biomechanics to track a nearby stance if the
original release would be far from the table or the player is in motion.
Issue the toss when the server is planted. Centre starts stay immediate.
The automatic setup is an assist for the scripted service animation.
The public packet remains v1. Local checkpoint version 4 adds the approach
target and pending request.

On the same 144 approaches all served, struck and landed two bounces.
The maximum speed at release was zero, the longest approach 346 ticks
(1.442 s). All 527 replay checks matched. QA passed eight view and grip
checks and the QA input test observed a single service input after keyboard,
emulated pad and disconnect handling. Browser Space served at 161 and a
point followed at 685. Parity was exact over 2,400 frames, 25 events and
two points. Next, address the 162 outward service faults when directional
inputs are added to a 729-trial stance and spin grid.

## Service cycle 2 — preserve directional placement from wide stances

With stage 1, 162 of 729 serves went out to the side. A wide release
0.52 m from centre left less room for an outward angle. Turn the blade
slightly toward the court at setup, proportional to release outside the
central ±0.16 m strip. No impulse or mid-flight correction is applied.

In node tests/engine/placement.mjs all 729 attempts landed. The 243
left-centre-right groups were ordered by lateral landing (previously
81 complete groups). The observed range was ±0.733 m. The 144 neutral
starts, all eight joint QA checks and 2,400-frame parity still passed.
Both targets ran 651,295 stress ticks and 10,418 restore checks. The
browser reached ticks 160/432. Space served at 177 with point at 702.
Next, preserve a one-tick service input during the ready hold after a let.

## Service cycle 3 — retain serve input during let recovery

After a let the v1 phase is ready while the rules hold remains active.
A single serve press on tick 11 of a 60-tick hold formerly started zero
tosses. Latch the edge immediately, permit preparation and let the
existing hold finish before triggering the toss. A second serve press
cannot overwrite the first request's aim, spin or power.

Native and WASM each accepted the original request exactly once on
tick 61 for edges at 1, 11, 59, 60 or 61. The integrated release passed
all eight QA checks, parity on 2,400 frames, 651,295 stress ticks and
10,418 restores. WebGL reached 160/432 and Space initiated serve 177,
point 703. Next, validate the new pending service checkpoint fields.

## Service cycle 4 — approach state and rollback

The setup checkpoint accepted four corruptions (NaN, an under-table
target, an unreachable lateral target and a missing service edge).
Share the stance projection between the motion request and restore
validation. Reject impossible targets and a pending service outside
the ready phase before touching live state.

Native and WASM rejected all four, then a restore during a moving
approach reproduced toss 413 and strike 508. The full matrix of 729
serves, 144 movement trials, 651,295 stress ticks and 10,418 restores
passed. QA passed eight release views. The browser input fixture sent
one Space command after movement and simulated pad use, entered rally
and observed 5.8 ms from key release to polling in that run. Next,
profile signed rotation immediately after contact for the controls team.

## Service cycle 5 — signed cut and topspin

New integration snapshot on 0b0176b with opponent 32eb579. The controls
diagnostic tests/controls/depth.mjs from 0aa1013 reported 0/45 opposite
spin pairs on engine a7753ba. The downward component of the backspin
command did not exceed the incoming vertical speed of the toss relative
to the moving blade. Compared 108 combinations of brush, pitch and drive
on the paddle and ball solvers. For a full cut, increase downward brush
by 2 m/s, open the blade and reduce forward drive by 0.4 m/s. Preserve
the zero-spin service and positive command. No direct spin edits.

The same controls diagnostic with CONTROLS_REQUIRE_REVERSAL=1 now reported
45/45 reversals. Median X-spin separation was 134.66 rad/s. All depth
and lateral pairs remained ordered. Both targets passed 180 signed
serves including mirrored ends, 657,790 stress ticks and 10,537 restores.
The release landed 729 placement and 144 moving-start trials. Parity on
2,400 frames was exact. All three QA grip widths passed and Chromium
Space served at 161, with point at 687. Next, examine low returns that
hit the mesh or sail long without changing the ball solver.

## Service cycle 6 — full charge cuts

The previous 180 signed trials ended at power 0.76. An expanded
7 × 5 × 6 × 5 sweep across the full command range found 13 deep,
hard cuts missing the receiver's side. With main 0b0176b, opponent
32eb579 and ball 5022c20, taper the power gain only on the top third
of cut strokes. Forward speed still increases with power.

The new sweep landed 1,050/1,050. Native and WASM also passed 700
mirrored signed attempts including both axes at full range. The controls
test retained 45/45 reversals and all 729 moving placement trials landed.
Release grip passed all widths and Space reached a point at 687. None
of those 1,050 serves would double bounce on the receiving half. Next,
inspect the low reply before introducing a shorter touch.

## Service cycle 7 — low drives

In 12 seeded matches with a near-side CPU pilot, 401/1,060 returns
below 1 m landed cleanly in the initial signed-serve build. Constant
extra upward brush improved net clearance but produced 531 misses in
1,440 attempts. Commit the predicted vertical velocity along with
the original swing target. Give falling balls more upward brush, reduce
forward drive at low heights and retain high strokes and deep chops.
Reject non-finite saved predictions. A separate sweep of identical
incoming balls gave 1,241/1,465 clean trajectories in the tuning set
and 1,410/1,646 for twelve held-out seeds.

With the full-charge taper, both binaries counted 1,986/2,636 clean
low returns, 211 net, 80 own side and 359 other misses. High returns
were 707/1,022. The 2,400-frame parity test covered 29 events, three
points and zero error. Grip passed at all three widths and real Space
served at 177, point 703. The first-reply service grid exposed a weak
soft push, 33/34 reaching the hitter's half first. Inspect separately.

## Service cycle 8 — soft underspin replies

An independent 1,050-serve matrix on PR #1 with opponent 32eb579
reproduced the ball team's issue, with and without ball 5022c20.
All 25 initial soft pushes came down on the hitter's half, 3.51–5.30
degrees elevation. Stage 7 increased elevation but bled too much
forward speed. Tested 36 combinations of face opening and forward
drive. Blend an open face and retain more travel on low power,
slightly negative spin commands. Full chops are unchanged.

32 of the 34 pushes in the expanded service matrix now landed cleanly,
against 1/34 for stage 7. The 12-match low-return sample measured
2,087/2,810 clean on both targets. Own-side bounces fell from 80
to 15 while other misses rose from 359 to 479, so the gain did not
extend to every rally type. Parity passed at 2,400 frames and the
three QA widths showed zero grip misses. Real Space served at 161,
point 686. Next, test an over-table stroke with the palm clear.

## Service cycle 9 — over-table clearance

A 1.35 m minimum target depth stopped the receiver reaching a short
ball. Reducing the minimum to 0.79 m and using the existing anatomical
reach solver allowed all 35 short trials to be reached, but the grip
centre dropped to 0.631 m. A hard post-step height correction caused
a 95 mm jump and killed the upward brush. Instead, prepare the approach
higher and roll the wrist around the face normal as the blade extends.
A sin/cos version differed by 1.11e-16 across builds, so interpolate
the wrist rotation using the engine's existing quaternion blend.

In the mirrored low-ball fixture the old minimum hand / blade heights
were 0.575 / 0.705 m. Both builds now report 0.833 / 0.847 m across
2,160 samples and at most 35.42 mm travel per tick. Release parity
returned to zero error on 2,400 frames. QA grip passed all widths.
Space served at 177, point 704. Next, blend a light short service
into the regular drive and check both bounces on the receiving end.

## Service cycle 10 — a genuine short touch

No double bounces occurred in the 1,050-service matrix on the frozen
engine. Sweep 17,388 combinations of forward travel, pitch, brush and
aim. Blend a slower drive and face angle on the lightest short serves.
The ball solver owns all flight, friction, rebound and spin.

70/70 mirrored short deliveries bounced twice on the receiving end
when continued without a receiver, compared with 0/70 equally light
deep serves. The 1,050 matrix included 35 such deliveries and 1,050
CPU contacts. All 45 paired spin commands reversed. The unchanged
release view and three extra short command traces across the same
three widths had zero hand-grip misses. Minimum sampled hand height
over the table in the short traces was 0.839 m. Native and WASM agreed
on 2,400 frames and 26 events with zero error. Space served at 161 and
the point ended at 688. A separate 945-case movement sweep found
132 short-service faults, 128 after backing away. Check the stance.

## Service cycle 11 — mobile server and wide cuts

128 of 132 faults in a 945-service movement matrix followed sustained
movement away from the table. Bring the rear stance up to the end line
before a short touch. Keep the footwork in biomechanics and apply the
same bound to saved stances. This recovered 939/945. The six remaining
failures were diagonal full cuts. Retain a little more forward speed
proportional to the lateral distance of a cross-court cut.

The release now landed all 945, with 945 CPU contacts and 667 clean
replies. Neutral movement remained 144/144, mixed placements 729/729.
Both targets passed 70/70 unopposed short and 0/70 deep double bounces.
All 45 controls spin pairs reversed. Zero parity error over 2,400
frames. No grip misses in the unchanged QA test or three extra short
traces across the same three widths. Space served at 161, point 686.
Next, inspect the real keyboard short request through the live bridge.

## Service cycle 12 — descent and first contact

Synced main a079f7d. The new movement, grip, rules, ball and animation
modules changed the traces. On the previous integration the late wide
swing differed by 165 mm at tick 419. The updated peers passed the
unchanged eight joint view and grip tests. No tolerance changes.

Added an independent 576-case release sweep and a second disjoint set.
These use the same keyboard depth bias, three spins, three lateral aims,
eight depth and charge combinations and eight seeds per set. In local
native measurements main achieved 220 and 210 clean first responses.
Cycle 11 achieved 342 and 327. Replaying committed swings at varied
blade angles showed a steep descent still sent the ball into the net.
Open the face with the committed drop speed, with less assistance for
a push which starts open. No post-contact adjustment.

The release and native probe counted 522/576 and 503/576, including
72/72 at the lightest short setting on both. The moving sweep reported
922/945 clean replies, parity was exact for 2,400 frames and all eight
joint QA tests passed. Chromium Space reached a point at 688. Next,
reduce long replies on rising drives.

## Service cycle 13 — rising drives

Deep feeds still accounted for 49 and 69 faults out of 216. Apply a
small closing rotation along the committed upward velocity, bounded
at 0.035 quaternion units. Both native and release sweeps now report
216/216 on deep feeds and 571/576, 572/576 across all three depths.
All 45 opposite spin pairs, the 945 moving deliveries and the eight
QA view cases passed. Native and WASM had zero delta over 2,400
frames, 29 events, two points. Space served at 177, point 698.
Next, check a strong cut over the table. The newer opponent chooses
that command for a short touch more often than main.

## Service cycle 14 — low, strong underspin

With opponent 383f695 the light short command prompted a full-power
cut at roughly 1.05 m from the net with 1.5–2.3 m/s of downward speed.
That response landed 0/72. Sweeps on copies of those pre-swing states
showed that a face-angle change alone failed for some very low drops.
Shorten the forward travel on hard, short, falling underspin attempts.
Open the face and reach up to 13 mm earlier when the target approaches
the tabletop. Preserve the command's brush, normal reach and speed limits.

A separate mirrored command fixture rose from 30/90 clean landings
to 90/90 on native and WASM. With opponent 5e761b6 the unchanged
tests/ai/grid.cpp passed at 1,378/1,440 short, 1,420/1,440 neutral,
1,440/1,440 deep. tests/ai/clearance.cpp reported 82/96 positive-trim
clean replies and 96/96 unopposed doubles. Main opponent retained
571/576 and 572/576 clean, 45/45 signed spin pairs and exact parity.
The eight QA tests passed. Space served at 161 and point ended at 684.
Next, check the actual keyboard short and signed launch paths.

## Service cycle 15 — live signed keyboard verification

The original Space browser test did not distinguish signed strokes or
check the receiver's first surface. Add --short-cut and --short-top
to tests/engine/keyboard.mjs. These hold ArrowDown and Q or E while
pressing Space in Chromium. The observer delegates every input to
the released module and reads the resulting contact packets.

Q generated +20.70 rad/s and a 0.157 m receiving bounce. E generated
−75.27 rad/s and 0.304 m. Both reached a CPU paddle, a clean near
table bounce and a point (832 and 800). These are live measurements,
not fixed timing assertions. Next, rerun the release matrix after
integration and profile difficulty against the merged gameplay peers.

## Analog cycle 1 — Estimate neutral contact brush speed from toss descent

These trials used release builds on e78884f during the service review.
Each step changes only the stroke or its tests. The engine supplies
poses, and the blade and ball solvers own the contact response.
The trim test samples five hold durations, three lateral directions,
three depths and 21 pressure settings through the standard pad reader
and WASM bridge. Hardware was emulated.

Partial trigger inputs had the wrong spin sign in 312/900 deliveries. Project vertical descent onto the blade before blending each brush direction.
866/900 signed, 823/945 landed. Recover the loss of control on neutral shots.

## Analog cycle 2 — Interpolate blade tilt between both brush directions

The simple projection sent 122/945 out. Blend an intermediate face angle through neutral and adjust for toss drag.
900/900 signed and 945/945 landed, max neutral 0.179 rad/s. Replace the descent estimate.

## Analog cycle 3 — Sample the drag model at the planned contact tick

A fixed drag offset ignored the flight model. Use the measured descent of the free toss at the planned strike tick.
0.125 rad/s max neutral on 945 pressure samples, 939/945 after movement. Inspect the six net clips.

## Analog cycle 4 — Restore cross-court drive on angled short serves

Cross-court half-trim serves clipped the net. Add drive proportional to lateral travel and remaining brush range.
945/945 moving serves reached the receiver and 911 came back cleanly. Check extreme inputs.

## Analog cycle 5 — Preserve short placement through intermediate trigger pressure

Broad stationary commands missed 97/6150 serves. Open the neutral blade and compensate for angled touch strokes.
6150/6150 ordered and signed within 0.151 rad/s of neutral at zero input. Check mixed motion.

## Analog cycle 6 — Limit outward blade turn near each sideline

495/10000 misses all started wide and aimed farther outward. Reduce the outward turn smoothly as sideline room decreases.
10000/10000 landed, 12 wrong signs on very gentle brushes. Inspect yaw and impact timing.

## Analog cycle 7 — Project neutral slip onto the tilted blade at contact

Very light trigger inputs still changed sign on angled serves. Use the vertical plane of the full blade normal and estimate time to contact.
10000/10000 deliveries with the expected spin sign or neutral, residual under 0.00717 rad/s. Test aerodynamic acceleration at contact.

## Analog cycle 8 — Account for drag at the estimated contact time

The timing estimate used gravity alone. Include the flight model’s vertical acceleration and test another 10000 commands.
20000/20000 clean deliveries, 18180/18180 signed nonzero commands and peak neutral under 0.000064 rad/s. Recheck on integrated peers.

## Analog cycle 9 — Check both service ends and the live browser gamepad path

Stationary tests covered one end and skipped browser sampling. Mirror the full native sweep and exercise both half triggers in Chromium.
12300/12300 native and WASM, worst neutral 0.000048 rad/s. Each emulated half trigger served once, +11.23 and −48.97 rad/s. Inspect the charged keyboard sample.

## Analog cycle 10 — Queue real tap edges before waiting for a rendered frame

A slow frame stretched Space into a 0.377 power charge and a 0.671 m receiving bounce. Queue both real key edges before waiting on rendering.
Three Q taps at 0.157 m and three E taps at 0.300 m. All six returned cleanly with the 0.65 m check unchanged. Rebuild and retest the merged game.

Reproduce with npm run release, bash tests/engine/run.sh and node
tests/engine/trigger.mjs. Run node tests/engine/approach.mjs --full
for the two 10,000-command cohorts. The browser probe takes one of
--short-cut, --short-top, --pad-cut or --pad-top as an argument to
node tests/engine/keyboard.mjs. The pad options emulate only the
standard controller API. Browser keypresses and the app loop are real.

## Pressure cycle 1 — React to the last accepted court support during an opposed blade contact

The regression harness used main 956c56e with AI 5e761b6 to reproduce
seven rejected ticks on seeds 19, 95, 117 and 176 at club, 159 and 173
at advanced, and 39 at elite. The pilot uses seed times 881. Reproduction
was independent of the browser driver, which passed seeds 0 to 127.
No real-world data or raw gameplay logs are needed for the fixtures.

The baseline exhausted 16 events in 242 of 28,800 opposed net trials. Engage the paddle support reaction only after a committed court contact.
Zero net failures, one of seven historical WASM stalls recovered. Table pressure still stalled 1,760 times.

## Pressure cycle 2 — Resolve repeated blade and surface impacts independently of the packet limit

A narrowing table gap could generate more impacts than packet slots. Separate the integration budget from published alternating contact pairs.
All 57,600 standard paths resolved. Seven rejected ticks replayed successfully in WASM. Inspect smaller gaps.

## Pressure cycle 3 — Retain an opposing witness through a continuing zero-time reaction

The compressed blade reappeared at zero time after a tape reaction. Keep the previous compression witness for a continuing zero-time hit.
Thin net failures fell from 14 to 8 in 28,800. Inspect consecutive hits on one blade.

## Pressure cycle 4 — Preserve first taps and final rebound during repeated blade contact

A rotating blade could generate dozens of tiny same-side taps. Keep the initial two and most recent taps in a continuous same-blade sequence.
All 115,200 thin and standard paths completed. Verify the surface normal on rim contacts.

## Pressure cycle 5 — Read each support normal from the actual accepted prefix

The observed normal came from a longer sweep than the committed segment. Read events and support normals from the same accepted prefix.
Seven historical paths completed. The stricter root check exposed 30 thin net failures. Re-sweep positive flight prefixes.

## Pressure cycle 6 — Continue free flight when a shortened prefix ends before the contact root

A shorter flight could end just before a predicted root. Advance by the actual free-flight duration and retry from the resulting state.
All 115,200 paths resolved with at most nine events. Check rejection with occupied packet slots.

## Pressure cycle 7 — Roll back rejected contact batches with pre-existing events

A rejected direct adapter call changed the ball and partly filled the packet. Restore the incoming ball and original event count on failure.
All 21 insufficient-capacity probes preserve their callers. Confirm final travel and passive energy.

## Pressure cycle 8 — Verify residual travel, edge support and passive energy on both targets

A final-state check alone would miss a truncated residual flight. Check final displacement, rounded end support and static energy on both targets.
All seven frames kept over 0.3 mm of remaining horizontal travel. Native and WASM agreed on 115,200 paths with no energy gain on 11,520 stationary blade cases.

Run bash tests/engine/run.sh for the native and Emscripten regression
fixtures. To run all 115,200 opposed paths pass --full to pressure.cpp
after linking it with native/*/src/*.cpp using C++20 and -ffp-contract=off.
The standard test uses 9,600 paths. The 96-pass guard fails transactions
that cannot consume the whole fixed step. Only repeated taps or alternating
contacts between the same actors are compacted for the event packet.
The solver continues to integrate their impulses and residual motion.

## Pressure cycle 9 — Reject malformed or overflowing direct contact calls transactionally

Four invalid standalone requests reported success on non-finite poses or flight overflow. Reject invalid start and end states and roll back any non-finite result.
Four rejections with no emitted events. Verify main and both compiled targets on the final head.

## Pressure cycle 10 — Track the supported ball across the finite playing surface

The new paddle replay exposed an absent finite table witness. Supply the playing surface dimensions to observeTable and point support to the net.
All 115,200 completed with paddle fd6fb2f but only 400 of 3,528 replay packets matched. Check event order before compressing.

## Pressure cycle 11 — Preserve distinct physical events until the packet needs space

Early packet compaction removed legitimate audible blade and table events. Keep all events up to the 13 physical slots and move the incoming velocities with any repeated events.
All eight original snapshots and 3,524 of 3,528 variations matched. Investigate four mismatches at seed 175.

## Pressure cycle 12 — Release the previous compression witness at a new table reaction

A stale held witness suppressed the next impact after a table rebound, changing spin by up to 30.34 rad/s. Release that witness at each new table reaction while retaining zero-time tape protection.
All eight paddle snapshots and 3,528 perturbations matched the independent replay. All 115,200 stress trials completed with a peak of 13 events. Recheck on the exact release build.

Use bash native/paddle/tests/engine_pressure.sh --require-live to
compare the live engine with the independent paddle replay. These
eight original snapshots are a different cohort from the seven above.
No changes to contact coefficients, input commands or scoring.
