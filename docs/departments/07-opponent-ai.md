# 07 · Tactical opponent

Use one `tt::ai::Opponent(seed, skill, side)` from `ai/opponent.hpp` per match player.
Call `step(snapshot)` once per fixed tick before physics and send the returned
`tt::InputCommand` to that side’s ordinary input handler. Reset on new matches,
preserve the object across points and copy it with rollback state. Difficulty
is a latency, perception, placement, movement and tactic preset. It never
changes ball physics. Only world positions, clock, phase, server and score
are observed. The forecasting frame uses +Z towards the receiver and Y above
the surface. The output uses world axes.

For hosts dispatching both input streams in TypeScript, bind the studio WASM
instance to `createModule(ctx).bind(wasm, seed, 'advanced', 1)` and call that
module’s `command(snapshot)`. This optional bridge supports one browser CPU per
WASM instance. Use a single dispatcher to avoid issuing duplicate commands.
The v1 frontend input hook is reserved for the human player. Engine d27f091
steps its own CPU in the far-side command slot and rotates the court for
changes of ends, so no extra dispatcher or changeEnds call is needed there.
Its shared stroke action uses a fixed contact target for either player's swing.
The AI cannot inspect that target or future ball state. Its stroke action consumes
power, spin and both aim axes. For a return, aimX is a blade control.
Call returnLane() for the tactical lateral target in world metres.

## Reproduction

```sh
npm ci
bash tests/ai/run.sh
# Activate Emscripten 4.0.10 before running the release checks.
WASM=1 bash tests/ai/run.sh
# After the engine, biomechanics, paddle, ball and match modules land
INTEGRATION=1 ENGINE=1 WASM=1 bash tests/ai/run.sh
node tests/ai/entry.mjs
# Optional extended skill-order test on a complete native build
build/ai/matches --league
```

The launcher compares native and WASM summaries. For separate peer snapshots
set `DEPS` to their native directory. Build a combined release before running
`entry.mjs` so the production bridge includes those departments.

### Cycle 1 · Observation and command path

The seed had no CPU. Added a delayed position history, flight estimator,
seeded planning, bounded movement, serve and swing edges, and a WASM input
adapter. On contracts 103eb86 with Emscripten 4.0.10 the release and actual
TS/WASM smoke passed. GCC exercised 1,200 synthetic feeds over three skills
and two sides. Every legal feed produced one swing and all 600 wide feeds
produced zero. Replacing unobservable velocity and spin left all commands
identical. These are command tests. Ball contact and the app match path
remain unverified until engine integration. Tuning values are provisional.
Next measure swing timing against varied independent trajectories.

### Cycle 2 · Bounce timing

The fitted speed ratio used a segment containing the impact. Over 500
sub-tick rebound placements the mean absolute error in the normalized kick
cue was 0.13355. Using clean intervals before and after the sampled minimum
reduced it below 0.001. Rounding the swing to the nearest tick also improved
timing. In `tests/ai/timing.cpp`, 665 valid independent 1.2 kHz trajectories
per level yielded 338 / 445 / 519 swings within 20 ms of the nominal 78 ms
lead for club / advanced / elite, up from 329 / 443 / 517. Mean absolute
errors were 24.60 / 17.43 / 12.86 ms. The release and adapter smoke passed.
This test estimates an apparent kick after visible bounces only. Fast balls
often require commitment before the delayed observation of a bounce.
Next test reach, recovery and short balls against moving roots.

### Cycle 3 · Braking against an acceleration-limited root

Linked the optional `tests/ai/footwork.cpp` against biomechanics 9ba2b8a in
a separate test directory. From 108 side, skill and offset combinations the
initial controller overshot laterally by up to 378 mm. Only 96/108 settled to
50 mm and 0.15 m/s within a second. Replaced the proportional drive with
a braking-distance speed target and a linear final approach. Now all 108
settle, measured lateral overshoot rounds to 0 mm and mean final error is
15 mm. Release, adapter and trajectory regressions passed. Compile with
`native/biomech/src/locomotion.cpp` alongside the AI sources after integration.
Next exercise repeated point tactics, especially predictable serves and
return locations.

### Cycle 4 · Service mix

Across 1,200 ready phases against two offset receivers, every serve began at
tick 179. Half went towards the open half of the court and 276 repeated the
same depth and lane. Added delayed receiver observation, seeded preparation
timing, pressure-sensitive depth, related spin variation and zone memory.
The same test now covers 52 start times, 900 serves into space, 664 short
choices and 116 consecutive repetitions. Exactly one trigger per phase.
Run `tests/ai/service.cpp` like the rallies fixture. Release and real WASM
adapter smoke passed. Next evaluate repeatable games with delayed strokes.

### Cycle 5 · Change of ends and scoring

A game test found that leaving difficulty on a physical court end caused the
initial elite player to lose 20/20 games when ends changed at five. On a rules
change of ends, call `changeEnds()` on each CPU, then swap the player-to-side
mapping. This mirrors learned placement and service lanes, discards pending
observations and retains the skill and random stream with each player.

The optional `tests/ai/games.cpp` fixture combines ball eaf9ae3, biomechanics
9ba2b8a and match f63d457. It synthesizes the serve through its first bounce
and outgoing racket velocity, accepts reachable contacts 19 ticks after
input within 100 mm of a nominal contact depth, and processes physical ball
and rules events thereafter. A 145 mm gate produced excessively long rallies
including a timeout with equal opponents, so a narrower gate was used for
both sides of the comparison. This is a command and scoring regression,
not a simulation of blade collisions or a competitive balance estimate.

The elite player now wins 20/20 in each starting position. Two advanced
players split their series 13–7. Over the 60 games, 815 points produced
4,759 swing attempts and 3,944 timed reaches. No wrong-player or duplicate
attempts were seen. All 60 deterministic reruns agreed on point and swing
counts, reaches, winners, longest rally and ticks.

`bash tests/ai/run.sh` runs the standalone tests. Set `WASM=1` to compare
native and Emscripten output, build the release and exercise the TS adapter.
Set `INTEGRATION=1` after the three peer departments land or point `DEPS` at
a separate native directory containing their modules. No peer source is
committed here. Next measure the actual engine’s stroke/ball interaction
when the ready and swing actions are connected.

A separate scratch release combined the same peers with architecture ac62bfc,
engine c7a117e and paddle eb23042. Chromium's entry test passed at 960×540
and 390×844 with ticks 163 and 389. Feature mask 15 included the CPU.
In the production bridge, the far root moved from −1.920 m to −1.948 m in
240 ticks. Phase remained ready, as this engine revision lacks serve execution.
All six native and WASM fixture summaries matched and the TS smoke verified
a serve from each end and one rally swing.

### Cycle 6 · Adjacent tournament seeds and real service flight

The first service across 256 adjacent odd seeds used only two release ticks.
Mixed the initial seed before the first xorshift draw. Now 47 distinct ticks
appear, with 256/256 clean receiver bounces in the production physics probe.
The paired human-serve sweep issued 256 CPU swings. Engine 7359e64 had no
active return pose and recorded zero return contacts. The original games
fixture still passed with its pinned peers. A newer ball model (c132d71)
reduced fixture reaches to 624/1,847 and broke the integration threshold.
Next recalibrate the bounce forecast using observable speed and approach.

Production probe peers were architecture f2385f6, engine 7359e64, ball
c132d71, biomechanics 1d54c76, paddle 8ac7375 and match fe59ce4. Chromium
entry passed at desktop and mobile sizes (ticks 151 and 354). Use
`ENGINE=1` with the full peer source directory for `tests/ai/engine.cpp`.
Use `node tests/ai/entry.mjs` after an integrated release to replay the
service sweep via the production WASM packet interface.

### Cycle 7 · Observable grip and a physical return

A constant 8% bounce loss missed the steeper service and higher table friction
in c132d71. Infer a sliding-loss prior from service angle and update it from
clean pre/post-bounce speeds observed on either side. In the 60-game fixture
the new peers went from 624/1,847 timed reaches to 3,995/4,799. First-feed
timing stayed unchanged. A probe against the old eaf9ae3 solver revealed
a separate failure with two advanced players, reaching 1,922 exchanges
without a point. Next test effort and precision over long rallies.

With engine cb1ad35 providing a return pose, 256/256 human-side service
variations now received a physical CPU paddle contact and a return bounce on
the human side. The Emscripten command and engine suites matched native.
In the combined browser release with controls 1dee5b0, Space served at
tick 133, followed by strikes at 228 and 439, a CPU return landing at 517
and a point at 632. Other peer versions match cycle 6. Future checks should
include a broader service and spin sweep.

### Cycle 8 · Sustained effort

The advanced mirror regression on eaf9ae3 exceeded 1,922 exchanges. A
bounded effort estimate now accumulates movement and stroke demand, decays
between efforts and broadens existing timing and placement error during a
long exchange. It resets at each point. No forced miss is introduced.
On 60 games each with the old and new physics, maximum exchanges dropped
to 31 and 20 respectively. Current peers yielded 810 points and 3,508
timed reaches. A browser Space serve at tick 119 produced a CPU strike at
425, return bounce at 503 and a point at 618. All seven fixture summaries
agreed across native and WASM. Next compare actual CPU-vs-CPU stroke cadence
and skill separation through the latest production engine.

### Cycle 9 · Full matches and counter timing

The new `matches.cpp` test passes one CPU through the human command slot
against the production advanced CPU. The engine handles every serve,
physical contact and point. In the first 24 best-of-five matches, the
elite preset won only 1/8 and put 450 returns on the table in 793 swings.
Fast pushes often went long. The controller now pushes only a slow short
ball, absorbs quicker approaches with a block and steps into counters by
up to about 52 mm. Adjusted drive pace, spin and depth selection.

With engine 5343ce6 and match de30e69 plus the other cycle 7 peers, the
24 matches completed 84 games and 1,468 points. Club / advanced / elite won
0 / 5 / 6 of 8 each. Elite landed 472 returns in 727 swings. Held-out
seeds 101–108 also gave elite 6 wins. These are small seeded comparisons.
Median alternating stroke gaps excluding service reception were 112 / 112 /
111 ticks (0.46–0.47 s), consistent with a supplied 25 fps, 80-frame
observation of apparent 0.4–0.7 s gaps. That short sample has occlusions and
40 ms sampling and does not establish a population range or exact impact
times. A compact step-in was informed by observed close-table recovery.
The integrated keyboard check served at tick 96, saw a CPU paddle hit at
402, the legal return bounce at 479 and a point at 594. Next inspect weak
club service reception and out-of-range command inputs.

### Cycle 10 · Service dip

A 256-serve production sweep found the club player contacting 239 serves
beyond 1.70 m. In one trace the predicted time to contact fell from 163 ms
to 4 ms immediately after the delayed bounce observation. The service was
accelerating after the bounce while the pre-bounce estimate assumed a slowdown.
Use the difference between two separated slopes over ten delayed samples to
detect downward curvature above gravity and drag. Blend the expected speed
retention towards a bounded faster kick. No hidden angular velocity is used.

With cycle 9 peers, the same club sweep went from 0 to 232 returns landing
on the far half. Mean contact-depth error fell from 220 to 49 mm. Advanced
and elite landed 236 and 247, with 28 and 16 mm error. No level had contacts
past 1.70 m. In 24 physical matches spanning 99 games and 1,950 points,
club, advanced and elite won 1, 4 and 5 out of 8 respectively. Median
post-reception stroke spacing was 111 ticks for each level. Chromium Space
served at tick 105, the CPU struck at 411 and its return landed at 488.
The point finished at 602. Next verify behavior around lost observations
and nonfinite positions at the optional browser adapter.

### Cycle 11 · Missing input samples

Two skipped ready ticks led to three service edges in one ready phase.
A nonfinite player root poisoned the next 109 movement commands in the
optional adapter. Keep the service latch through missed ready ticks, discard
discontinuous rally history, and neutralize invalid root input. Reject
invalid ball positions only after the observation delay. Skip forecasting
while committed, but continue recording observations for the next rally turn.

Native and Emscripten dropout tests now saw one service edge, 109/109
recovered movement ticks and one return on a feed with two hidden samples.
The release and TS/WASM smoke passed, including real skipped deliveries and
recovery. Next validate longer interruptions and missing direction reversals
against the engine replay path.

### Cycle 12 · Interrupted flights

Clearing the entire observation history after one missing tick lost swings
on 168 of 990 interrupted flights. Index delayed samples by absolute tick,
reject mismatched timestamps and use the last clean history for gaps up to
three ticks. Disable curvature measurement across uneven sample intervals.
All 990 feeds now produced one swing with no duplicates across native and
WASM. The standalone release and TS adapter checks passed.

In a separate combined release of cycle 11 (82d7f39), all ten fixture
summaries agreed across native and WASM. Chromium desktop/mobile advanced
to 172/424 ticks and keyboard Space served at 88, produced a CPU return
at 394, its bounce at 471 and a point at 586. Peer versions were
architecture 48e0af8, engine 9d2f01a, ball 3fbc483, paddle ee23263,
biomechanics b0eceb1, match c8f9f24 and controls c3059a5. Cycle 12 native
matched those production scores, 0/7/5 wins out of eight each over 101
games and 1,887 points. Next compare skill separation on a larger sample
with paired seeds. Eight matches cannot establish a general ranking.

### Cycle 13 · Compact counter stance

The expanded cycle 12 production series (96 seeds per level) completed 288
matches and 22,130 points with the current cycle 12 peers. Club / advanced /
elite won 16 / 57 / 73 against advanced. Median match-level post-reception
spacing was 111 ticks at every level. The complete integrated native and
WASM summaries agreed on all ten fixtures. Chromium Space served at 73,
CPU struck at 379 and its return landed at 456.

Used the three consecutive phase midpoints from [reference research](../reference/calibration.md)
as one 163 / 101 / 115 tick challenge. Every path, placement and root in this
fixture is synthetic. The baseline overstepped on compact counters. Just
200/600 advanced and 200/600 elite contacts had the biomechanics balance
estimate at or above 0.75. Kept the feet closer to centre when the ball
fits the ready grip’s asymmetric transfer range (200 mm across the body,
360 mm to the racket side). Both levels retained 600/600 reaches within
eight ticks of the synthetic arrival, with 418 and 500 meeting the balance
threshold. Club went from 397 to 407. Actual browser Space produced a CPU
contact at tick 383 and a return landing at 460. Next add a measured response
to wide shots that need a crossover and retreat.

### Cycle 14 · Wide-ball retreat

On 480 wide feeds per level the previous controller never moved the root
back beyond 2.02 m at impact. Tested candidate intercepts up to 120, 200
and 280 mm deeper. The largest reduced advanced reaches to 427 from 456.
Use the 120 mm option only for wide, sufficiently high shots with estimated
timing uncertainty under 105 mm of travel. The normal intercept remains
available when the deeper target is too low or late.

On cycle 12 peers, advanced / elite now retreated at 359 / 360 contacts
with 167 / 180 crossover sequences, retaining 456 / 480 feasible reaches
respectively. Club retained 405 and prioritized the earlier contact.
These are modeled root and reach metrics. The physical CPU sweep again
returned 256/256 human serves. In Chromium the service at 97 was met at
403 and landed at 480. Next train the receiving stance on repeated patterns.

### Cycle 15 · Anticipating patterns

A simple average followed the most recent ball into the wrong lane on all
80 alternating returns per level. Added exponentially weighted switching
and repetition evidence, mirrored on a change of ends. A middle ball
reduces confidence. The estimated lane affects the initial stance only.
Movement and reaction limits are unchanged. In a deliberately predictable
sequence after ten warmups, each skill now leaned correctly on all 80
alternating and 80 repeated feeds. Alternating-lane mean forecast error
fell from 602/647/709 mm to 36/9/5 mm at club/advanced/elite. All 13 native
fixtures passed with cycle 12 peers. Chromium Space served at 93, CPU hit
at 399, return landed at 476 and point ended at 590. Next compare actual
service landing locations with the intended lanes and depths.

### Cycle 16 · Lateral service placement

An offset grip and late aim choice put 57 of 512 seeded services in the
wrong half of the receiver’s court. Select a lane after 64 ready ticks
using the delayed receiver sample, then move into a stance via ordinary
input. Only release the stored serve command at the scheduled tick. The
same 512 serves now landed on the intended side. Mean absolute lateral
error from the normalized aim target fell from 224 mm to 49 mm. Left and
right mean landings were −373 mm and +372 mm. The 14 native fixtures passed,
and the browser produced a CPU strike at 463 and return landing at 540.
Short and deep service averages still differed by just 31 mm. Next
separate landing depths while retaining playable service reception.

### Cycle 17 · Service depth

The current blade model uses spin and power to resolve the serve. Widened
the power interval and corrected for brushing. On the cycle 12 peer set
the two mean landing depths changed from 822/853 mm to 790/913 mm from the
net, clearing a 100 mm separation gate. All 512 landed in the intended half.
These are relative categories. The shorter group is still deeper than
the requested target. Club/advanced/elite reception landed 199/242/250
of 256. A wider trial interval cost too much reception accuracy at the
first two levels. All 14 native checks passed and Chromium registered a
CPU strike at 390 and landing at 467 after a Space serve at 84. Next
check larger match samples and pressure-dependent return placement.

Cycle 17 follow-up with the same peers. All 14 native and WebAssembly
fixture summaries matched. Release and both browser viewport probes passed.
In 288 production matches with seeds 1–96 per skill, near-side club,
advanced and elite won 13/63/69 of 96 against advanced (21,261 points).
Near-side advanced exceeded 50%, so this is not a claim of balanced play.

### Cycle 18 · Joint power and depth control

Rebuilt with same-repository peers 1d85306 (architecture), d27f091
(engine), 01b92ed (ball), 4bb2915 (paddle), 710048b (locomotion),
7da7e61 (match) and 4590d3b (controls). The engine now drives the
blade with both aimZ and power. Deep serves landed at 1.083 m on
average and only 156/169/169 of 256 receptions landed by skill.
Accounted for both contributions and added drive-range checks. Service
means returned to .790/.913 m, and 199/244/252 receptions landed.
All 512 services landed on the intended half. The 24 physical matches
finished with median rally gaps of 107/108/107 ticks. Chromium Space
at 80 led to CPU contact at 383 and landing at 463. The new locomotion
balance model separately reduced the club cadence score to 321/600,
below the existing 380 gate. Next restore compact stroke balance.

### Cycle 19 · Compact counter balance

The added weight-transfer cost in the cycle 18 locomotion model put only
321/381/499 of 600 contacts per skill above .75 balance. Reduced the
need to move the entire stance on the grip side, fading the adjustment
from 580 to 780 mm off centre. Increasing across-body reach as well hurt
service reception, so the original cross-body limit remains. The same
tests now gave 392/434/500 balanced contacts and 430/600/600 timed reaches.
Wide feeds retained 401/451/480 reachable strokes of 480. All 108 recovery
runs settled, 24 physical matches finished and Chromium showed a strike
at 385 and landing at 465. In a separate 20-match probe, 741 of 793
near-player serve receptions landed, but only 46.2% of those landed in
the intended half. Next account for lateral contact offset in return aim.

### Cycle 20 · Cross-court return placement

On the cycle 18 peers, using a normalized target coordinate as the blade
control ignored the predicted X offset at contact. A linear fit over 1,359
landed returns in 20 simulated matches suggested roughly 640 mm of travel
per full yaw command. Compensate for the offset, cap the request, then
apply the player's motor error. The new angles fixture excludes requested
targets within 100 mm of the centre. Among 197 directed receptions per
skill, correct-side landings increased from 55/86/115 to 122/154/168.
Mean error on landed directed shots fell from 541/561/578 mm to
378/436/468 mm. Many wide targets still exceed the available yaw. Total
receptions landed decreased from 199/244/252 to 195/242/249 per 256.
The 24 production matches had a median 109 ticks between alternating
rally contacts for each level. Chromium showed CPU contact at 376 and
landing at 455. Next assess why later counter strokes go long or hit net.

### Cycle 21 · Low, fast counter strokes

Cycle 20 completed all 15 native and WASM checks on the cycle 18 peer
set, plus desktop and mobile WebGL, pause and restart. Only 70 of 178
fourth-shot attempts landed at advanced in the production fixture.
A broad reduction in hitting power helped some third shots and stalled
the following exchange. Instead absorb pace on incoming drives above
5.7 m/s and below 200 mm over the table. Vary power and spin with
the predicted height. Fourth-shot returns landed on 106 of 166 attempts.

Also tested engine 5026727 and locomotion 6b0e1d7, keeping other peers
fixed. Advanced fourth-shot returns improved from 42/133 to 53/129 in
that separate set. All 24 matches finished. The skill order in this small
sample was inverted (6/3/1 wins of 8), so a larger sample is needed.
Chromium Space at 127 produced CPU contact at 427 and landing at 506.
Next investigate court rotation and skill balance on this newer engine.

### Cycle 22 · Separate tactical risk from skill and mirror the court

With the newer cycle 21 peers (5026727 and 6b0e1d7), the previous head
passed 15 native/WASM comparisons but showed an inversion in a longer
physical series. Club/advanced/elite won 66/46/26 of 96 matches each
against advanced. The pilot occupied the near-side input. Alternating
the initial server and changing one skill parameter at a time implicated
excess routine attack risk. A separate test rotated a service and rally
180° with the same seed. None of the 360 pairs matched, because random
lane, elbow, read and aim offsets stayed fixed in world coordinates.

Rotate offsets with the player, keep a shared risk budget on contested
returns and leave high-ball finishing and service tactics skill-dependent.
All 360 mirrored service and rally pairs now match command for command.
The new extended matches test played 1,165 games and 22,205 points.
Wins were 24/46/62 of 96, with 111/112/112 ticks between alternating
rally contacts at the median. This checks the order for those seeds and
that opponent only. Chromium Space produced a strike at 424 and return at
507. A disjoint run on seeds 97–192 gave 22/41/58 wins of 96 over
22,645 points. Next check updated engine peers and replay continuity.

## Service reception and follow-up exchanges

The initial integrated comparison uses presentation f8c7684, engine a7753ba
and AI 32eb579. Each service depth covers 32 seeds, three horizontal lanes,
three spin trims and five charge levels. Success requires a real first return
landing on the opponent's half. “Short” denotes the keyboard depth setting.
The physical possibility of a second bounce is a separate question.

### 1. Earlier service interception

All 1,440 short serves reached the racket, yet only 70 returns landed.
Neither untrimmed nor positive trim produced any successful replies. In a
release browser trace ArrowDown and Space produced a strike at tick 523
and a bounce on the receiver's own half at 574. Recognize a service from
the opposite-half bounce and take falling balls nearer the estimated apex.
The controlled rally fixture now checks the chosen strike plane with the
existing 10 cm and movement constraints. The grid returned 579 short,
1,417 neutral and 751 deep. The untrimmed browser case still hit the net.
Next, measure how opening the face changes those falling returns.

### 2. Blade angle on the descent

A shorter step alone left 892 short replies touching the net. Scale the
opening of the face with estimated downward velocity using the existing
spin control and drive the push forward. Short returns rose to 1,159,
neutral to 1,427, deep stayed at 751. ArrowDown and Space produced a
strike at 506 and a legal landing at 578. Only 238/480 positive-trim
short returns landed. Next, inspect steep drops near the table edge.

### 3. Over-table reach

For slow, sharply falling balls allow a further 15 cm of approach, then
recompute the flight and adjust the push by depth. No player or paddle
transform is assigned. All 1,440 short serves still reached the racket.
1,393 landed including 480/480 neutral trim and 435/480 positive trim.
Mean absolute depth error was 43 mm. Neutral and deep reached 1,423 and
751. Browser strikes at 516 and 512 landed at 592 and 589 with short
neutral and positive trim. Next, examine long deliveries still rising.

### 4. Space for a rising serve

Only 27/480 deep negative-trim replies landed. Choose a later contact
when the estimated rise and speed leave enough room to retreat up to
20 cm. Require that the later forecast is still playable. Deep returns
rose to 1,213 including 277 negative-trim. Short and neutral were 1,393
and 1,427. A held deep KeyQ browser serve still sent the reply long
after contact at 526. Next, absorb more of the incoming pace.

### 5. Absorbing the pace

At a long interception reduce power and vary the block's brush using the
per-stroke draw. Deep returns reached 1,420 including 472/480 negative
trim. Short and neutral held at 1,393 and 1,427. The three-keyboard-case
release fixture recorded strike → landing ticks 436 → 512, 407 → 480
and 434 → 574. Release entry checks also covered pause and reset.
Against advanced, club/advanced/elite won 28/42/84 of 96 matches each
across 22,192 total points. In a separate 20-match advanced mirror test
1,625 points included just 12 with six or more contacts. 80.2% had a
net touch, which includes playable deflections. Next, inspect low counters.

### 6. Countering a low return

After observing a reversal, take a compact low counter over the table if
the earlier window is still open. Use a varied push in that window.
Limit the step to central balls to preserve balance on the crossover.
The same 20-match sample produced 72 points with six or more contacts
out of 1,463 and a 67.8% net-touch rate. In 288 full matches the three
levels won 30/44/80 of 96 against advanced. Median gaps were 106/107/108
ticks at 240 Hz. The timing, cadence, controlled rally and full-match
fixtures passed. Next, investigate lower clearance on the fastest short
placements and the abrupt end of longer exchanges.

### 7. Positive-trim short taps and physical clearance

I checked the low-return hypothesis with the same integrated engine plus
the 5022c200 ball solver. No unopposed second bounce occurred on 1,440
short placements. In 96 positive-trim taps, the original AI returned
zero cleanly. Median elevation at the first tick after impact was 4.17°.
Replaying a copy of the ball from that tick at fixed speed, horizontal
direction and spin, the median first clean angle in a 0.25° grid was
18.25°. This diagnostic never runs in the controller. At iteration 6,
54/96 cleared without touching the net.

Additional power or opening the face further did not improve this case.
Allow up to 5 cm more approach only for steep drops. The 96 taps now all
clear, with median post-hit height 0.979 m and elevation 2.32° against
a median first clean sample of 1.75°. On the original peer set the short
grid rose to 1,438/1,440, neutral and deep held at 1,427 and 1,420.
Next, test the low fourth-ball counters separately by pace and height.

### 8. Low counter push or block

A frozen-input comparison tested 42 power and brush combinations from
copies of match states. On slow, low balls a more open push helps. Faster
ones need a softer block. Use the predicted speed and height to vary both
controls. In 20 advanced mirror matches the mean contacts per point rose
from 3.81 to 4.02 and the server won 48.8% of 1,524 points. In the longer
288-match test the three levels won 36/52/73 of 96 with median rally gaps
of 108/109/110 ticks. The keyboard cases landed at 499, 476 and 578.
Only 11 of 51 sixth-shot trials admitted a clean landing at any of 130
sampled timing and stroke settings. Next, vary the preceding contacts
while preserving short serve recognition and normal swing constraints.

### 9. Variation before the rally and a skill regression

All 512 opening CPU serves against a centred receiver had previously
landed between 20 and 50 cm from the centreline. Spread the aimed lanes
from elbow to wide and vary both serve pace and spin within the existing
speed budget. Of 512 serves, 40 now landed inside 20 cm and 94 outside
50 cm. All 506 directional serves landed on their chosen half, with mean
lateral error 50 mm. The 20-match sample averaged 3.93 contacts and
included two points with at least eight contacts. All three keyboard
cases passed. However, a 288-match sweep gave 51/45/74 wins per 96,
failing the skill-order gate. The wider angles also lowered club's
correct-side returns to 140/184. Keep investigating before release.

### 10. Wide service return

With the wider opening, yaw saturation left many crosscourt attacks on
the wrong half. When the receiver is stretched and the server is near
centre, play down the line or at the elbow. Of directional returns that
landed, 179/180, 185/185 and 197/197 reached the intended side. Club's
mean lateral error fell from 424 mm to 226 mm. Two independent 288-match
sweeps gave 24/46/79 and 35/44/75 wins per 96, restoring the skill order.
Release keyboard replies landed at 508, 468 and 546. The 4,320-command
grid now returned 1,438/1,414/1,390. All 50 deep misses went long.
Next, reduce the pace of the straighter attacking return.

### 11. Keep the straight attack on the table

Trade up to 0.12 power for 0.16 brush when returning almost straight.
The 4,320-command native grid now returned 1,438/1,421/1,438 at short,
neutral and deep on both the early peers and the native peers in a079f7d.
The latter returned all 96 positive-trim taps cleanly. On early peers the
release keyboard cases produced 421 → 499, 415 → 488 and 406 → 546.
The two 288-match leagues gave 39/40/72 and 21/44/76 wins of 96 per tier.
That first difference is small. On a079f7d native peers the first league
gave 30/50/73, with median gaps 109/110/111 ticks. Difficulty ordering
is empirical and depends on seeds and opponent.

After INTEGRATION=1 ENGINE=1 WASM=1 bash tests/ai/run.sh, run
`node tests/ai/keyboard.mjs` with Chromium and the controls module installed.
Use `build/ai/matches --league` and `build/ai/matches --holdout` to reproduce
the two seed ranges. The physical clearance diagnostic is in
`tests/ai/clearance.cpp`. Next, test interrupted input delivery during
point resets and check more combinations of placement and charge.

### Integrated stroke cycle 1 — absorb a fast counter

After synchronizing main 956c56e, the keyboard test and the rally test
described different problems. The native short grid still returned
1,378/1,440. The unchanged tests/engine/low.cpp counted just 532/1,393
clean contacts below one metre here, and the integration reviewer also
measured less than 40%. A separate replay of public commands on copied
pre-swing states favoured a low-power neutral face on fast rising drives.

At estimated 5 m/s or more, use that block on a low counter. The original
low fixture now counts 869/1,703 clean, above its 50% floor. Advanced
fourth shots are still at 37/229. Next, handle slower responses. All
counts in this section are native unless marked otherwise.

### Integrated stroke cycle 2 — respond to slow blocks

The neutral block exposed a slow fourth ball. A hard cut from this
height was frequently short. At a delayed speed estimate below 3.6 m/s
play a short, open push, and use a compact loop for intermediate pace.
Clean low replies rose to 2,154/2,863 and high replies to 1,151/1,390.
Advanced fourth balls rose to 173/264, with 270/630 points reaching
six paddle contacts and a median gap of 136 ticks. No shared collision
or scoring change. Next, reproduce the reported long-match rejections
and diagnose the preceding committed stroke.

### Integrated stroke cycle 3 — timing at the table

On 956c56e plus the original opponent changes I reproduced seven
rejected engine ticks in 576 matches. Club seeds 19, 95, 117 and 176,
advanced 159 and 173 and elite 39, each with a near pilot seeded with
881 times the engine seed. Diagnostic reads of the committed target
were 20–24 mm above the table in those cases. No read of that target
enters the opponent.

Allow the delayed rising arc to reach a higher interception. Check
predicted height at the expected 75 ms blade arrival before committing
over the table. All seven matches now finish, including one rally
lasting longer than 3,600 ticks that still progressed normally. Clean
low returns 2,258/2,942. Advanced fourth shots 144/220. Next, verify
the wider seeded replay and inspect signed short-service misses.

### Integrated stroke cycle 4 — descent margin

Both 288-match engine sweeps completed after cycle 3. Club, advanced
and elite won 6/41/71 then 7/50/75 per 96 against advanced. The short
tap still fell rapidly during the swing. At 0.28 charge, mean measured
height on a positive trim was only about 7 cm above the surface.

Advance the start of the pickup by at most 22 ms where the estimated
drop consumes the height margin. The 96 unopposed positive-trim taps
all bounced twice. With a receiver, clean returns rose from 82 to 89,
and median post-contact height from 0.831 to 0.860 m above the floor.
The short grid rose from 1,378 to 1,400 of 1,440, with zero net touches.
The 12-match clean low count remained 2,258/2,942. Next, check the
long replies on higher, moderately charged short serves.

### Integrated stroke cycle 5 — depth on the push

At 0.64 charge on the short command, neutral and positive trims
returned 84 and 82 of 96. The outgoing ball often went long from a
higher contact. Reduce forward power progressively over the observed
20–25 cm height range while retaining the steep-drop pickup.

The same two groups now return 96 and 94 of 96. The unchanged native
depth grid reports 1,426 short, 1,439 neutral and 1,440 deep returns
per 1,440, all without tape. The engine's clean low and high counts
are 2,412/3,130 and 1,218/1,441. Next, add lasting regression coverage
for the rejected ticks and later strokes, then check the release.

### Integrated stroke cycle 6 — lateral reach

All 12 misses at the lightest short input in the preceding sweep were
at the positive lateral limit. At a similar estimated height and depth,
some backhand-side interceptions left at over 7 m/s in depth while
others travelled at under 6 m/s. Move the stance toward that pickup
as required arm extension over the table increases. The input still
uses the same slew, acceleration limits and public movement interface.

Clean short taps rose from 276 to 288 of 288. Positive-trim median
height was 0.860 m and clean landings 96/96. The five-charge keyboard
grid landed 1,438/1,440 short, 1,439 neutral and 1,440 deep. Next,
turn the later exchanges and the failed matches into regression tests.

### Integrated stroke cycle 7 — later-stroke regression coverage

The short match fixture skipped all seven reproduced failures. It
also only checked the first four shots for return quality. Replay the
seven seeds on every run, emit the skill, seed and tick on rejection,
and require at least half of fifth and later racket hits to find the
other half before any other surface. Existing checks remain in place.

Native and Emscripten 4.0.10 produced identical summaries in all 31
matches. The seven regression matches ended in 477 points. The three
eight-match samples produced 471/706, 772/1,105 and 1,060/1,421 clean
late strokes, with median gaps of 130, 134 and 135 ticks. Recheck the
exact branch head through the built application, the full seeded
leagues and the unchanged shared engine suite before integration.

### Integrated stroke cycle 8 — intermediate charge

The fresh keyboard-mapper fixture passed the tap cases but returned
only 532/576 at a 161 ms hold on 7a6b6f5, short of the fixture's
540 requirement. The misses comprised 18 neutral and 26 positive
trim replies. Height estimates around 23–26 cm still got the extra
pickup power because the ball was close to the net.

Fade that extra drive as the observed height rises. On the release
WASM, tests/ai/openings.mjs now passes 576/576 at all eight timings
(4,608 total). A local native ten-charge sweep from 0.516 to 0.894
rose from 5,647/5,760 clean replies to 5,760/5,760. The regular grid
returned 1,440/1,439/1,440. Twelve integrated matches gave 2,295/2,959
clean low contacts and 1,152/1,383 above. The seven regression matches
finished in 515 points. The mapper fixture leaves the server idle after
release and does not estimate human win rates.

Next, verify the exact integrated commit with both native and WASM
leagues, the shared keyboard path, CI and the engine's original gates.

### Deep receive cycle 1 — test both engine revisions

On main 956c56e with opponent 3ec2936 the neutral first serve produced
64/64 human contacts at the existing 395th tick over even seeds 0–126.
Overlaying the engine from 9ee00e63 reduced that to 39/64. The unchanged
tests/engine/rally.cpp failed on seed 0. In a local trace the new
delivery triggered a deep block on 32 trials. Those accounted for all
25 misses. The controller was interpreting depth alone as incoming pace.

Require evidence of pace before committing to a soft block on a long
serve. Human contact rose to 64/64, with 62/64 third balls landing in
the paired experiment. The original engine retained 64/64 contacts
and 29 landings. Next, check powers and spins on each side of the new
decision boundary. No swing timing or test threshold changed.

### Deep receive cycle 2 — smooth pace selection

Varying command power from 0.15 to 1 by 0.05 and spin from −0.3 to
+0.3 by 0.1 over 32 new seeds revealed a sharp change. The largest
difference between consecutive mean depth exit speeds was 1.79 m/s
on 9ee00e63 and 1.50 m/s on 956c56e. Blend the brush and power by
estimated incoming pace. Both builds returned all 4,032 openings.
Largest changes fell to 0.62 and 0.64 m/s, respectively. Next, check
whether the switch in planned depth still creates a sudden pace change.

### Deep receive cycle 3 — use available distance

At a partial positive trim, the paired response speed fell from
8.14 to 7.52 m/s when power changed from 0.65 to 0.70. Scale pace
absorption by the amount of retreat beyond the ordinary strike depth.
The largest adjacent difference across all power groups fell to 0.57
and 0.52 m/s. Both returned all 4,032 and all 4,032 fixed human swings
connected in each build. The clean low contact test passed on each
build. Next, restore tactical variety lost to the continuous blend.

### Deep receive cycle 4 — preserve the defensive option

The preceding partial-spin test produced no deliberate soft block in
either build. Allow a defensive decision or a stretched stance to
take more pace off the blade, keeping the transition continuous in
the available room. On the paired build 112 blocks returned among the
4,032 attempts. All CPU replies landed, and the fixed near swing
connected 4,023 times. The original engine retained 4,032 hits by
both sides. All 64 neutral swings still connected in either build.
A wider sweep with signed spin and lateral aim reached 3,166/3,168
and 3,162/3,168 CPU landings, respectively. Next, protect the human
return and pace response in automated coverage.

### Deep receive cycle 5 — guard human third-ball access

The engine's standard rally check covers a single neutral seed. It
could not detect the largest pace discontinuity on the partial trims
of the 956c56e build. Add tests/ai/third_ball.cpp to the integrated
AI fixture set. It measures the human response across 64 seeds and
checks 672 more CPU replies at neighbouring powers. It never supplies
an incoming ball or changes the original test.

Before the change the paired experiment with 9ee00e63 returned
39/64 contacts. On 956c56e the largest consecutive median speed
change across the additional grid was 2.170 m/s. After the change
both builds reached 64 contacts and 672 clean CPU landings.
The peak differences were 0.163 m/s with the revised engine and
0.416 m/s with 956c56e. The revised engine also passed the original
rally test, three live keyboard trials, the 4,608 mapped openings and
all 45 spin pairs. The independent nine-match pressure comparison
across native and WASM gave 880,990 ticks, 9,654 events and zero
peak difference. Next, check the synchronized release and the full
skill order. These measurements concern specific engine revisions.

Native sweeps on the two builds completed all 1,152 matches. Against
advanced, the near pilot in club/advanced/elite won 9/55/73 per 96
then 8/49/77 on 956c56e. With the engine at 9ee00e63 the corresponding
wins were 8/48/84 and 6/54/67. The command sweep from paddle
ce52c8e still found opposite signed spin on 37/360 returns with the
first build and 48/360 with the second. The 2,000 analog inputs found
143 and 261 respectively. Each build landed every first reply on
these two samples. No contact assistance was enabled.

### Final QA correction — reachable reply after a short serve

QA found a regression that the neutral third ball did not cover. Using
the unchanged match fixture from 10ce2063 with engine 2b597c1e and
paddle 34f70a0c, I reproduced 4 clean third balls from 5,440 stationary
keyboard attempts at b93b8bf7. Of 2,722 accepted third contacts, 1,871
landed on the striker's own half. A traced short pickup used maximum
power and full cut together. In seed 0 the outgoing ball had −75 rad/s
of X rotation, and a drive at tick 460 bounced on its own side.

Keep the early step in. When the estimated contact is over the table
and still descending steeply, use the existing compact push. The seed 0
example now leaves with +84 rad/s and the same drive reaches the far
half. The timing sweep now gives 1,706 legal landings out of 5,440 and
209 own-half errors. Thirty late attempts had a contact before the
command. None of these landed. No changes to physics, controls, timing,
rules or fixtures. These are deterministic input sweeps, not win odds.

The CPU short service grid retained 1,440/1,440 correct replies and
96/96 on positive-trim taps. The neutral test retained 64/64 contacts
and 62/64 landings. The unchanged low test gave 2,607/3,377 clean
below 1 m and 1,184/1,353 at or above it. For the paired release run
native/match/tests/replies.cpp --keyboard and pipe its output to
node native/match/tests/replies.mjs --keyboard. See PR #64 for final
parity and pressure results.

## Tier calibration on the integrated engine

The visual history still runs at a fixed delay. At the first observed incoming
reversal, draw a short additional decision time. Keep observing during that
interval. A projected crossover can shorten the hesitation, with the same
observation floor and movement limits as any other ball. The motor stream is
seeded separately so extra draws leave the sequence of tactical draws intact.
Reset both streams for a new match and copy both with a rollback.

| Preset | Observation delay at 240 Hz | Extra decision ticks | Power and spin error scale |
|---|---:|---:|---:|
| Club | 54 | 0–8 | 0.120 |
| Advanced | 39 | 0–5 | 0.065 |
| Elite | 27 | 0–3 | 0.035 |

These are gameplay assumptions. The [reference ledger](../reference/calibration.md)
supplies three phase spacings for the existing cadence stress test. Its 40 ms
frame interval and occlusions cannot establish player reaction distributions.

Swing timing now favors small errors within its existing bounds. At commitment,
scale independent triangular power and brush offsets by observed pace, planned
power and the existing rally load. The normal input limits apply. Low counters
use a compact push below 4.1 m/s, or blend compact and full loop controls over
18–26 cm of predicted height when looping. The controller never selects an
outcome. No extra error depends on which player is ahead.

### Checks

Run `INTEGRATION=1 ENGINE=1 WASM=1 bash tests/ai/run.sh` with the README
toolchain. For the additional native panels run `build/ai/counters --holdout`,
`build/ai/matches --league` and `build/ai/matches --holdout`.

- `reaction.cpp` compares 512 seeds per tier on one synthetic feed. It
  changes the visible path and rival position in a second stream and requires
  identical commands until the observation delay expires. First lateral input
  on 8f98c201 was always tick 56, 41 or 29. Mean onset is now 58.45, 42.49
  and 29.86 ticks, with standard deviations of 2.55, 1.66 and 1.05 ticks.
- `counters.cpp` uses a scripted serve, a production advanced reply and a
  near-side pilot at each skill. It checks the reply contact position across
  tiers before comparing third balls. A clean return reaches the far table
  first. A loss after contact requires an actual point against the pilot
  before a legal return. A playable net clip can belong to neither category.
  These controlled openings provide an execution-error proxy. They cannot
  separate forced errors from unforced errors in live matches.

| Tier | Clean / 384 on 8f98c201 → now | Losses / 384 on 8f98c201 → now | Holdout losses / 768 | Match wins / 96, seeds 1–96 | Match wins / 96, seeds 97–192 |
|---|---:|---:|---:|---:|---:|
| Club | 226 → 300 | 138 → 75 | 160 | 7 | 9 |
| Advanced | 245 → 331 | 112 → 51 | 107 | 51 | 49 |
| Elite | 261 → 350 | 100 → 34 | 69 | 64 | 67 |

Each opening panel includes neutral, varied and short serves. Short openings
still produced 56 of the 69 elite losses in the larger panel. The match
columns use an advanced opponent. These seeded results do not predict human
win rates. The integrated host at the base revision selects advanced. Tier
selection for the other rows uses the existing native opponent constructor.
