# Reading the rally

Use the exports from `src/design/index.ts`. Call `resolveSettings(saved, isPractice)`
before a session. The default is advanced difficulty and right-handed play with review only
between points. Live instruction is opt-in for practice. Pass the resolved difficulty
to `opponentTuning` for opponent calibration targets. A host dispatching a separate
CPU channel can pass `session.read().opponent.skill` as the third argument
to the opponent module's `bind`. Use club, advanced or elite. Only the identifier
is binding. Numeric values are design targets derived from the AI profile and
do not reconfigure native physics. Difficulty never changes the ball,
contact rules, score or the human player's input window. Avoid changing it mid-match.

After a point, call `reviewOpportunity({ heightM, setupMs, marginM })` with contact
height relative to the net, available preparation time and intended clearance to
the nearest edge of the receiving half. Skip review when these measurements are missing.
The result compares three actions.

| Action | Reward | Cost | Coaching cue |
| --- | --- | --- | --- |
| Contain | Time to reset | Low pressure | Shorten the stroke and play through the middle. |
| Drive | Take initiative | Needs balanced preparation | Meet the ball in front and leave room inside the line. |
| Finish | Maximum pressure | Slowest recovery | Commit on a high ball when set and aim inside the corner. |

Each shortfall from a tactic's targets contributes a bounded cost. Multiply the remaining
margins together so a severe timing error cannot be offset by a generous target.
Discount the pressure by that result, subtract a risk penalty and allow for recovery.
The highest value is the suggested action. These are original coaching heuristics.
They never determine whether a shot lands or change a player's inputs. The native engine
retains authority over outcomes. Validate the coefficients in play before treating
the model as representative of human decisions.

## Session API

The app registers `createModule(ctx)` once. A menu or coach can retrieve the same
instance via `designFor(ctx.root)`. Call `configure(saved, drill)` at the start of a
block and `configure(saved)` to return to a match. Use `read()` for a detached view
of settings, opponent targets and practice status. No DOM, renderer or input ownership
is required. The adapter listens to the ordinary studio event stream.

A playable feed begins when a far serve or stroke bounces on the near half. Evaluate
the first bounce after the near player's stroke. Use world coordinates in metres
for the returned target. No visible target is necessary if guidance is off.
Each block has ten chances. Depth needs seven hits in the deep central zone.
Touch needs six first bounces within 68 cm of the net to start, then six within
48 cm to confirm mastery. A missed confirmation returns to the wider target
until mastery. The target stays fixed during a block. Switch needs five deep
alternating corner hits, at least two per side and at least one pair of consecutive
hits. Mirror the starting side for left-handed players. A switch miss still advances the target. These drills test placement only.

## A practice session

The `progress` in `read()` tracks best results and completion counts for the current
difficulty. Two consecutive passes earn mastery. Missing a later target cannot erase
a skill already shown. Changing difficulty brings up the separate records for that
opponent level. Leaving a block early gives no credit. Records live in the arena
session and confer no physical or scoring advantage.

The block `review` recommends repeating the drill, moving to another one or testing
the skills in a match (a null recommendation in a completed review). Use the cue
after play stops. The largest failure category determines whether to work on
recovery, safe contact or placement, with ties resolved in that order. Turning off
guidance suppresses the review while retaining the result.

## Match debrief

With guidance enabled and practice inactive, `read().match` exposes results for the
last 32 official points. Split by server only when the serve event was observed.
Count missed or faulted returns only after a playable near-side bounce. Six points
and six observed opportunities are the minimum for a drill recommendation.
If three or more short feeds cause misses, they account for most misses and
at least half of short feeds were missed, suggest touch first. Other frequent
misses lead to depth work. Sustained exchanges lead to switching direction.
Withhold a suggestion if none of these patterns is present.

After a match event, suggest at most one difficulty step when at least 20 points
have been recorded and a Wilson interval (z = 2.576) for the pooled point share
excludes 50%. Include up to two previous completed rematches from this session.
Require agreement with the latest point margin and official match winner.
After a suggestion, skip the next completed match. The `difficultySample`
contains pooled counts and `fullMatch` always contains just the latest match. The interval is a heuristic for withholding weak suggestions. Match points
can be correlated. Never apply a suggestion automatically or use it to manipulate
the score. A new `configure` starts a fresh match sample.

## Calibration playtest

Run `npm test -- tests/design/playtest.test.ts --reporter=verbose`. A fixed seed generates
2,048 best-of-five series per scenario with independent point outcomes, playing each
game to 11 by two. The fixture sends 339,472 point events through the public adapter.
It deliberately isolates advice from physics and opponent implementation.

| Near-side point chance | Before, change at finish | Revised, change at finish | Expected |
| --- | ---: | ---: | --- |
| 25% | 1,782 | 1,799 | Over 80% lower, none higher |
| 50% | 212 | 29 | Below 5% either way |
| 75% | 1,798 | 1,815 | Over 80% higher, none lower |

Keep the last 32 points for recent rally feedback. The match event closes the
sample. The rematch test also runs 1,024 eight-match sessions at each of two
point chances. At 50%, 79 sessions got advice. At 65%, all 1,024 sessions got
advice to move up and none to move down. No consecutive prompts. Recheck with real match traces
for serve bias, rally length, learning effects and differences between controllers.

## Placement diagnosis

For a missed target, measure the larger of the bounce's lateral and depth gaps
from the marked rectangle. Positive Z is short and positive X is right from
the near player's view. At completion, return a direction and median distance
in centimetres only with at least three examples in a strict majority of
off-target landings. A tie gives no directional claim. Do not confuse missing
the ball or hitting the net with a measured placement error.

## Native placement sweep

After integration of the six native departments, build this optional calibration
from the repository root. Files below `build/` are local and disposable.

```sh
mkdir -p build/design
g++ -std=c++17 -O2 -ffp-contract=off -Inative native/{engine,ball,paddle,biomech,ai,match}/src/*.cpp tests/design/native.cpp -o build/design/sweep
build/design/sweep -0.5 > build/design/left
build/design/sweep 0 > build/design/centre
build/design/sweep 0.5 > build/design/right
node tests/design/native.mjs build/design/left build/design/centre build/design/right
```

This samples one opening per reset, seed zero, stationary near player, power
0.55 on serve and a single return command. Sweep nine aims, five spins, eleven
powers and thirteen swing times. Count the first playable return through the
public event hook. If the opponent or return timing changes, check pending
outcomes before interpreting the results. This experiment compares targets
under identical attempts. It does not estimate a human player's success rate.

| Service aim X | Landed | Touch at 68 cm | Touch at 48 cm | Left target | Right target |
| --- | ---: | ---: | ---: | ---: | ---: |
| −0.5 | 1,267 | 212 | 24 | 255 | 443 |
| 0 | 1,013 | 165 | 11 | 4 | 518 |
| +0.5 | 516 | 59 | 14 | 296 | 4 |

These were early results. Retesting with engine e7eff58 and AI b671ec5
gave 617, 248 and zero left targets respectively. Aiming right on serve
no longer produced a single legal return in this stationary sweep.

Check the actual keyboard range with `node tests/design/strokes.mjs --openings`.
Over four serve holds, five shots, three return aims and 31 trigger offsets,
left, neutral and right serves produced 76, 98 and 51 left targets in 1,860
trials each. The right targets numbered 102, 106 and 1. A total of 36 centre
trials ended without a scored feed. Keep the switch drill's `openingCue`
focused on recovering to play the next target. No prescribed serve direction.

### Interpreting edge contacts and tempo

A native table event supplies the ball centre. For confirmed edge contacts within
one ball radius of the surface, use the closest point on the table to measure
placement. Keep interior target lines exact. A floor or net event cannot award
placement by itself.

A short real-time sample at 25 frames/s showed apparent alternating stroke intervals
of about 0.4–0.7 seconds, with occlusion and a 40 ms frame interval. Use this as
context only. Across the three sweeps 14,547 first opposing paddle pairs after the
serve ranged from 111 to 132 ticks (0.4625–0.55 s). Their narrow distribution is
expected for a fixed opening and restricted timing sweep. Avoid assuming all rallies
share that cadence. Neither timing limits nor contact outcomes are changed by design.

## Integrated browser check

After integrating the app, native teams and controls, run `npm run release` and
`npm run dev`. With Python Playwright and Chromium installed, run
`python3 tests/design/browser.py` against the Vite development server. Override
`--url` or `--chromium` if needed. Space must serve through the ordinary root
page. The check also instantiates an isolated WASM engine in that page. Two
resets must each report one fresh point. The uncommanded return can miss or
strike an idle blade. After a reset, a successful swing must leave only the latest
attempt. Compare both results with the actual paddle and table events. The swing
at tick 399 is a calibration fixture for the revisions in the department log.
Recheck the native sweep if physics or controls change.

When the event clock rewinds, discard in-flight reviews and the active block
but keep completed progression. A serve after a completed match starts a new
sample even on a continuous clock. Use `configure` explicitly at menu transitions.

## Contact review and keyboard calibration

For depth and switch practice, `lastOpportunity` evaluates the latest resolved
return. Use it between points. It needs a far and near paddle contact in order.
The measured interval is an upper bound on available preparation. The suggested
action assumes aim at the requested zone centre. Neither the actual aim nor the
player's recovery can be inferred from the v1 event alone. Give no such advice
for touch, a missed ball or a serve with no observed paddle contact.

After an integrated release run `node tests/design/strokes.mjs`. This evaluates
controls commands through the WASM bridge on a fixed opening with a tap serve.
Offset each trigger by 65–155 ticks after the opponent hit at three-tick
increments. Test four hold durations and three lateral aims. These are synthetic
keyboard states with no footwork. Recheck after movement or strike tuning.

| Stroke | Landed out of 372 | Deep central targets |
| --- | ---: | ---: |
| Block | 53 | 15 |
| Drive | 53 | 32 |
| Loop | 1 | 0 |
| Loop with reduced spin | 44 | 26 |
| Push | 54 | 21 |
| Smash | 49 | 26 |

In the first engine revision tested, reducing loop spin with the existing backspin trim
restored a usable return. Investigate across more incoming heights before
changing any default. Controls and engine own the stroke bindings and response.

## Moving a training record between arenas

Call `exportProgress()` for a compact versioned JSON string containing completed
practice cards only. At session setup, `restoreProgress(text)` replaces these
records as one operation and enters a fresh match. On invalid data it returns
false and leaves the current session unchanged. Neither live rallies, partial
blocks, scores nor external player identifiers are included. The host owns storage.

## Displaying coaching prompts

The optional `coaching().tactic` line follows a failed return only when
the measured topspin changes the recommendation to a compact block.
It clears on serve or let. Omit the line during play or when absent.

Call `session.coaching()` for a displayable cue. A null result means hide the
prompt. Use `read()` for menus and detailed statistics. Only opt-in practice
guidance provides target geometry during the rally. Only show the serve
suggestion when the local player is ready to serve. A review waits until the
rally ends, even if the tenth attempt resolved earlier. Quiet mode hides every
prompt and still records the practice result.

## Reading the incoming spin

`measureReceive(event, state)` uses the post-tick ball velocity and spin on the
near bounce. Project angular velocity onto the horizontal axis perpendicular to
the path. If horizontal travel is (vx, vz), that axis is (vz, 0, −vx) divided
by horizontal speed. A positive component denotes topspin. The vertical component
describes sidespin. Ignore rotation about the direction of horizontal travel.
Multiply each component by ball radius and divide by 3D speed to compare rotation
with translation.

`practice.lastReceive` is available after the return resolves, including a miss.
A missing or mismatched snapshot produces no reading. A same-tick blade response
can overwrite the bounce state, so exclude it from analysis without discarding
the official outcome. Only `practice.receiveSplits` after a full block groups
measured attempts, stroke faults, landings and targets. Counts need not sum
to ten if samples were missing.

The strongest absolute ratio below 0.15 means light spin. A second component
at least 70% as large means mixed spin. Otherwise use the dominant component.
These are coaching categories. They have no effect on contact, ball flight or
scoring. When faults dominate a failed block, suggest a spin adjustment only
on a repeated pattern in a single clear group. No cue comes from whiffs alone.

After integration run `node tests/design/strokes.mjs --vary-serve` to compare
the same loop with and without a spin reduction. Repeat 60 attempts per setting
at each of seven serve holds from 0 to 360 ms. The initial sweep found 32/420
landings with the normal loop and 104/420 with reduced spin. All seven openings
improved. They share a seed, return direction and stationary starting stance.
An integrated retest with engine e7eff58, AI b671ec5 and main cf14115 found
85/420 landings under **both** settings. The opening-specific advantage did
not persist. Compare the compact block with the player's current return in
practice. Avoid prescribing a spin change based on this benchmark.

## Testing depth control

After an integrated release, run `node tests/design/strokes.mjs --depth`.
Pair all five strokes at offsets 82–112 ticks by three, four holds and three
lateral aims. Change only the depth input. For engine e7eff58 and AI b671ec5
the short, neutral and deep controls landed 211, 200 and 192 of 660 attempts.
They hit the depth target 145, 153 and 153 times. Among 133 sets with three
legal landings, 129 deep returns went farther than the short return. The median
paired gain was 32.51 cm. Require at least 50 complete sets, 80% positive
comparisons and a median gain over 10 cm before relying on the direction cue.

After repeated short or deep misses, try one depth adjustment at the same
stroke effort. This tests a direction without promising a target hit. The
landing rates include all timings. Matched distances omit failed returns.

### Contact before the bounce

A pre-bounce contact gives no placement attempt. When the near blade meets
the incoming ball clearly over the table, immediately followed by a lost
point on the same tick, `practice.earlyContacts` increments. The between-point
prompt reminds the player to wait for the bounce. No timing inference follows
a win, delay or contact within one ball radius of the edges. Use the outcome
from the engine for scoring. The advisor does not judge obstruction.

In the 5,580 keyboard trials, 33 of the 36 unscored feeds met these criteria.
All other unscored contacts had Z from 1.351 to 1.355 m, within the end-line
uncertainty region. `--openings` labels those three as pending. The benchmark
stops on the first resolved attempt to avoid assigning a later contact review
to an earlier landing.

## Difficulty in native play

Use the optional fixture after all six native departments are integrated.
It selects the engine's opponent profile directly before the match. This lets
us test all nine matchups even when the browser only exposes the default.
The near player uses a second native opponent with a separate seed. Both
players act on the same pre-movement snapshot. No trajectory is injected.

```sh
mkdir -p build/design
g++ -std=c++17 -O2 -ffp-contract=off -Inative native/{engine,ball,paddle,biomech,ai,match}/src/*.cpp tests/design/series.cpp -o build/design/series
build/design/series > build/design/events
node tests/design/series.mjs build/design/events
```

Read each row as near skill followed by far skill. Eight seeds per matchup
alternate the starting server. Check latency, aim error and attack targets
against the native profiles. Verify every point count through the public
session and disallow changes mid-match. At engine e7eff58 and AI b671ec5
the initial advisor suggested 10 changes in 48 unequal matchups, all in
the expected direction. No changes in 24 equal matchups. These are seeded
automated matches. A low signal rate can reflect similar playing strength,
particularly the club player winning 310 of 619 points against advanced.

Run the same file with `--rematch` to preserve up to two prior results in
each pairing. Rematches can rewind the clock. Ignore a completed sample
when the sequence of point ticks and winners exactly repeats a retained
match. Matches over 256 points get a standalone review and clear the history
to bound storage. No match log is serialized with practice progression.

The follow-up integration with engine a7753ba and AI 32eb579 produced
5,446 points across 72 matches. On those traces the current single-match
criterion gave zero changes. Rematch pooling gave three suggestions, all
in the expected direction. Treat this as a conservative prompt for large
mismatches. Adjacent CPU levels can have similar observed point shares.

## Service effectiveness

After integrating the engine, opponent and controls run
`node tests/design/service.mjs --matches`. Keyboard and simulated standard
gamepad commands must agree across 108 combinations. The WASM fixture plays
16 even seeds for each, then four full match seeds per pattern with a
stationary near player. Compare short and neutral flat taps, deep and
neutral backspin taps and alternating short flat and deep backspin taps.
Use a 60 ms block command 35 ticks after a playable near bounce.

Read `match.servicePatterns` for the most recent 32 points. Each side has
close and beyond bands. The 68 cm line describes the first receiver bounce.
A short command can land beyond that line. It is not a prediction of a
second bounce. Require observed service bounces on both halves and discard
lets. Count a reply only after a receiver contact and return bounce on the
server's half. All won counts use the near player's perspective.

Use `match.followUp` for the full match. The two rows track service by
the near player (serving) and the far player (receiving). Read `returned`
for playable replies, `thirdBalls` for replies the server played back
legally and `thirdBallLosses` for losses before that third shot landed.

After the match, first check for unanswered winning deliveries in both
bands together, then individually. Next check for the losing server
repeatedly losing before landing the third shot on a playable reply.
Each pattern requires at least eight wins for the match winner and at
least 80% of deliveries in the relevant sample. For unanswered serves
exclude opening wins and require the remaining lead to exceed 1.96
times the square root of at least 20 remaining points. For a third-ball
weakness use the opposite service role as described below.
If evidence elsewhere is insufficient, show `serviceAdvice.cue` for
unanswered serves or `thirdBallAdvice.cue` for a follow-up weakness
and break rematch pooling. Keep the official outcome unchanged.

On main a079f7d the CPU contacted every close opening but returned
none of 416. Hold ArrowDown and tap Space. With this setup and the block
above, the server won 86/86 service points on seeds 0–3. ArrowUp with
Q and a Space tap also gave 86/86, as did alternating the two. A neutral
flat tap produced 78/168. Q without a depth modifier gave 0/89 and the
stationary block landed zero third balls. These automated probes identify
specific weaknesses to investigate in the native response and in recovery
after service. They measure neither human win rates nor physical controller
latency. The advisor never changes the opponent or difficulty automatically.

For browser verification, add `--menu --short-serve` to the Chromium check.
If software rendering is too slow, `--compact` uses 640×360 for the wide
viewport while retaining the 390×844 narrow check.

## Reading the first bounce

Run `node tests/design/receive.mjs` with the integrated native opponent.
Choose from 405 keyboard commands at nine trigger times, five strokes,
three lateral aims and three depth settings. Each key is held for 14 ticks
and released 15–55 ticks after a near bounce. This isolates placement and
timing with no footwork. The first 16 odd seeds calibrate the command, then
80 fresh seeds measure the fixed choice for each target.

For switch, one return must redirect a feed from the middle or opposite
side into a deep corner. Allow 10 cm either side of centre for a middle
feed. Measure at least 19 cm of lateral change from the near bounce to the
far bounce toward the requested side. Keep the goal at five with two per
side and a linked pair. Use `practice.criteria` for the complete instruction.
A straight reply can hit its target without demonstrating redirection.

For switch, also test an eight-tick press released 10–55 ticks after the
bounce. Screen 855 commands with 16 feeds each. For each incoming side
and requested corner, test the top twelve on 48 more seeds (odd numbers
from 1001 through 1095). Rank by total hits on all 64 feeds. Use odd
seeds 3001–3639 for evaluation. The adaptive comparison sees only the
requested corner and the side of the server's first bounce when choosing
a command. The fixture replays
actual events with the reset clocks offset to concatenate ten receives.
Each of 301 overlapping windows per hand contains two ten-feed blocks
drawn from 320 seeds outside calibration. Require at least 15 two-pass
windows per starting side and none for a fixed short block. These
overlapping windows measure reachability, not independent player odds.

## Practice after a restart

When the server wins before a reply, keep the target and explain the missing
feed. After another unanswered close serve, suggest a deeper delivery.
After a longer one, suggest returning to a neutral serve.
`practice.canServe` is true only for an incomplete drill when the engine
is ready for the near player to serve. It is independent of prompt visibility.
For host integration call `configure` after restarting. Then wait for the
first frame to learn the server. Do not infer availability from cue text.
With the app running, use `--practice --short-serve --compact` in the
browser check. Hold Arrow Down and E through a Space tap. The opening
serve must land within 68 cm of the net as scored by the session. Practice
selection uses the API, then the real keyboard plays up to two more
services through the app.

## Timing evidence

Run `node tests/design/receive.mjs --timing` on the integrated release.
Keep the stroke fixed and delay the trigger by 0, 2, 4, 6, 8 or 12 ticks
at 240 Hz. Use the near bounce and blade timestamps for the observed
`practice.bounceToContactMs`. A missed ball, simultaneous contact or
missing bounce gives no value. These samples measure contact timing.
They cannot determine how quickly a person saw the incoming ball.

A second pass compares 311 overlapping ten-feed windows from 320 seeds
using a regular short block, an eight-tick delay, and the two alternating.
The benchmark deliberately keeps both constant schedules as controls.
With main 0b0176b, engine a7753ba, AI 32eb579 and controls 0aa1013, neither
constant schedule produced a timing cue. In the alternating set, 32 windows
showed later contact on faults and none showed earlier contact. Many mixed
blocks lack enough comparable samples. Never force a timing conclusion.

For depth and touch only, `practice.timing` compares target hits with
faults at the end of a block. Group by incoming lane, spin family and
service versus rally. Require at least three examples of each outcome
and a majority of the block's faults in one group. Within that group
allow at most 25 cm of spread on either table axis, 0.5 m/s of speed
spread and 0.20 spread in each signed spin ratio. Require non-overlapping
contact times and at least four ticks between the two medians. The cue
compares the player's own successful and unsuccessful contacts. It is
a suggestion to test, not a new strike deadline.

## Personal practice milestones

Use `practice.milestone` during a build block. A null value means the
full criterion stands on its own. A milestone starts at three hits for
depth, two for touch and one for switch. Raise it to one more than the
median of the last three completed build scores for that drill and
difficulty when that number is higher. With fewer scores, use the best
available score. A goal at or above the pass mark disappears. The
milestone stays fixed for the whole block. Confirmation and mastered
drills keep only their full criterion.

For switch, a milestone requires a redirected hit. Check `redirectDue`
and `reached` before reporting success. Straight-only blocks contribute
zero to recent form while preserving their actual hit count and best.
Milestones have no effect on passes or mastery. Recent form is local to
the arena. A successful profile restore starts fresh while retaining the
loaded best scores and mastery.

Between points the optional `coaching().progress` line accompanies the
main instruction. Show it separately from the corrective cue. Suppress it
for rallies, a full pass or an urgent issue such as a premature hit.

After generating the native series trace, run
`node tests/design/challenges.mjs build/design/events`. The 72 matches
are divided at seed four and replayed once per drill. Each run uses the
same official events and starts another block after the point ends.
CPU players are trying to win points. Incidental hit counts help tune
early goals and cannot estimate human completion rates.

Use `practice.remaining` for the number of feeds left. A true
`practice.canPass` means at least one successful finish still fits
the target schedule. It assumes ideal future feeds and does not predict
a return. For switch it accounts for both corners, the linked pair
and redirection. The equivalent field for a personal milestone is
`practice.milestone.reachable`. When a milestone is no longer possible,
the coaching line gives the remaining count and focuses on the next
return. Players still finish all ten attempts and keep the actual score.

To repeat a finished block in the same match, call
`session.continuePractice()`. Pass another drill ID to change exercise.
The method returns false during a rally, before the block ends, at match
end or for invalid input. It keeps guidance, handedness, difficulty and
the last native server. At match end use the normal host restart.
The browser check additionally plays a separate WASM session on the page
with scripted keyboard commands through PlayerInput. It checks readiness
immediately after a continuation, saves progress and restores it in a new
arena. The active match in the page stays separate.

## Third-ball feedback

An unanswered serve is different from losing after a legal reply.
When a concentrated third-ball weakness accounts for the result,
`match.thirdBallAdvice.losses` separates misses, first bounces on the
server's side, net contacts and other outcomes. A net clip followed by
a legal bounce counts as a successful third ball. Require a strict
majority for a specific cause. Retain neutral advice for a tie or an
unclear landing. Never assign a stroke error to the receiving player
when the server was responsible.

Run `node tests/design/third.mjs --search --paired` after building
the integrated WASM. The first table compares five strokes on short,
neutral and deep backspin deliveries. The sweep uses eight opening
seeds to select a candidate, 80 to evaluate it and 80 further seeds to
test paired block gestures. The sweep replays independent commands.
The paired comparison samples actual press and release times in the
simulation. Hold the stroke key for 60 or 120 ms and release 30 or 35
ticks after the near bounce, with neutral or deeper aim. Where a CPU
returns no short serves, no calibration candidate is selected.

The combination of engine e78884f and AI 5e761b6 on a079f7d provided
69 playable feeds per paired setting. At the earlier release with a
120 ms hold, deep aim landed 18 and neutral aim landed zero. This
motivates trying a deeper block after repeated own-side bounces.
No raw shot or power is changed. The sample does not justify prescribing
the same release instant for all feeds.

## Difficulty after a one-sided opening

Run `node tests/design/service.mjs --pressure` for 16 full WASM matches
per delivery choice. Read the opponent's reply and block from a stationary
position. Count points by server independently of the review. The separate
`tests/design/pressure.test.ts` fixture controls receive success while one
player always loses their service point on the third ball.

When both concentrated opening patterns occur, subtract both sets of
winning points together before testing for a wider advantage. The points
come from different servers. For a third-ball weakness alone, apply the
same rule to short and long matches. Allow a suggestion if the opposite
service role has at least 16 points with a margin above 2.576
times the square root of the count. A lower option uses the player's
deficit on receive. A higher option counts only service wins after a
legal reply and third ball against all points served. Both require the
current and pooled point samples to support the step. Neither can change
the opponent automatically.

Show `match.difficultyReview.cue` alongside the optional level suggestion.
The review is null without a suggestion. Its basis is `points` for the
pooled match sample, `receive` for all points received this match or
`rallyOnServe` for wins after a legal third ball out of all points served
this match. The optional `focus` keeps a specific correction available
when a level suggestion replaces standalone third-ball advice. Counts
refer to the stated sample and can exceed the recent 32-point window.

## Starting role and opponent calibration

For a wider sample, run `build/design/series --extended > build/design/extended`
and pass that file to `node tests/design/series.mjs build/design/extended --extended`.
Add `--rematch` for four independent eight-match sessions per skill pairing.
The first server comes from the actual serve event. Check that the even
and odd seed groups really alternate. Validate every suggestion against
its reported sample, the official winner and point margin and the rule
against consecutive prompts. A reversal in this report compares a proposed
step with the CPU skill order. A CPU can beat a stronger player. Use the
rate over a distribution of seeds when reviewing balance.

For a continuous keyboard comparison run `node tests/design/service.mjs --held`.
Use one PlayerInput for a whole match, tap serve and hold the block for 14
ticks before releasing it 35 ticks after the bounce. Verify that the service
input still matches the isolated command, then check every reported receiving
and point count against the full event sequence. The isolated comparison
uses a 60 ms block. At 240 Hz the continuous press is about 58 ms, so the
two trials also differ slightly in hold duration.

Use `--matched` instead of `--pressure` to replay a block charged for
exactly 14 ticks without preparation frames. Compare it with `--held`
to isolate preparation. Add `--details` to each run to print the
per-match results as a JSON array on the last line, in the same order.
The held version also verifies that every release has the expected
aim, spin and power within floating point tolerance.

## Direction and incoming lane

Run `node tests/design/lanes.mjs` on the integrated build. Compare 64
opening feeds for each of five keyboard aim settings and four release
delays in ticks. Each paired trajectory through the receiving bounce
must match in tick, position and velocity. The aim column uses the
requested stick fraction, with the actual command subject to the normal
control margin. Half aim uses the precision key. Keep the player stationary
and hold the block for 14 ticks.

Read fromLeft and fromRight as legal returns by incoming side. Mean X
covers legal landings only, in metres. Wide and long describe the first
observed sample below table contact height after the stroke. These labels
are diagnostic estimates and can overlap, with wide counted first. They
do not affect scoring. A net touch followed by a legal landing remains
legal. Do not infer handedness or physical controller latency from the
keyboard results.

Pass `--steps` to compare stationary play with holding A or D starting
one tick after the near bounce. Match the input through the bounce
across every timing, aim and movement choice. This is a controlled
comparison of the available response, not an estimate of human reactions.
