# 18 · Game design

Use `npm test -- tests/design` and `npm run build` after npm ci. Tests exercise the public
`src/design/index.ts` entry point. The department does not change physics, score or bindings.

## 1 · Establish tradeoffs

A single best stroke would make positioning irrelevant. The shot review now contrasts pressure
with preparation, height, placement margin and time to recover. Four independent AI presets
and sanitized settings keep difficulty separate from live guidance.

Four tests passed against the initial repository at bf60b5b. A synthetic grid of 14,858
opportunities selected contain 10,015 times, drive 3,962 and finish 881. Each exceeded
the 500-case minimum. Added preparation never raised risk. This grid includes impossible
or desperate contacts and does not estimate real shot frequency. The baseline had no game
entry point yet. Next, score bounded practice blocks against engine-reported outcomes.

## 2 · Make the module usable through the studio contract

The first revision (e22478a) lacked the new entry hook. Aligned to 103eb86,
moved tests to Vitest, and attached a three-drill observer to studio events.
Ten playable feeds close each block. A let cancels the feed, a net clip stays live,
and a double bounce counts once. A left-handed player starts on the mirrored corner.

All 11 Vitest tests and the production build passed. A Chromium check on the Vite
root page dynamically imported the module, used its real DOM root and delivered
30 scripted on-target returns. Each drill scored 10/10. No page errors. The app
itself still only shows the startup banner, so this is an adapter check, not a
live engine run. Next, close the gap between a block result and a coaching plan.

## 3 · Reward repeatable skill

At 915365f a single ten-ball result disappeared at the next block. Added separate
records per drill and difficulty, two-pass mastery and error-specific reviews.
All 14 tests, production build and the 30-return Chromium adapter check passed.
A 7/6/8/7/3 depth sequence promoted only on the fourth block and kept its
8/10 best after a setback. Six consecutive perfect blocks recommended match play.
Dropping a nine-attempt block awarded zero completions. Next, measure performance
under match pressure without intervening during the point.

## 4 · Measure match performance

At 0025758 match events had no review path. Added a bounded 32-point window,
server splits, evidence-based drill selection and a guarded next-level suggestion.
A test initially counted one missed return on a feed with no table bounce. Sharing
the practice return observer fixed that result to zero. A 14/20 sample suggested
no change and 20/20 suggested one step. A 100-point trace retained only the final
32. All 19 tests, build and three-drill browser fixture passed. Next, quantify
false recommendations from repeated sampling and refine advice timing.

## 5 · Validate recommendation stability

At 1dda20a the rolling window suggested a level change during 732 of 2,048 balanced
series and at the finish of 212 (10.35%). Wait for the native match event, use
all points and widen the uncertainty band. Across 6,144 seeded best-of-five
series the mid-match count dropped to zero. End-of-match false suggestions
fell to 69/2,048 (3.37%). The two skewed samples detected 1,934/2,048 and
1,949/2,048 mismatches, both above 80%, with zero reversed suggestions.
22 tests, production build and Chromium adapter checks passed. See docs/design
for the reproduction command. Next, test drill criteria for unintended shortcuts.

## 6 · Require an actual change of direction

At b794303 aiming at a single corner for every attempt passed the switch drill.
Reproduced the false pass, then required two hits per corner and a consecutive
pair on opposite sides. Kept the five-hit goal and added a corrective cue.
Across all 1,024 binary result patterns per hand, passing patterns fell from
638 to 574. Neither fixed corner passed for either hand. All 24 tests, build
and 30-return Chromium check passed. The studio app does not yet load modules.
Next, validate the hook with the native event path as integration becomes available.

## 7 · Match the opponent interface

The CPU adapter at 3bd7d2a recognized only one of four initial difficulty names.
An isolated test invoked its actual TypeScript bind method and captured reset
arguments with a test double. After aligning the choices to club, advanced
(default) and elite, all three yielded the expected IDs 0, 1 and 2. No sibling
source is included in this change. All 25 tests, build and Chromium fixture
passed. The host must still connect the CPU dispatcher. Next, inspect practice
difficulty and feedback using less regular placement traces.

## 8 · Diagnose consistent placement errors

At 81fe26b every misplaced return got the same cue. Five new traces initially
failed. Added dominant-axis gap measurement, a strict-majority check and a median
for resistance to outliers. Synthetic blocks recovered short, left, right and
deep offsets of 20, 10, 20 and 25 cm respectively. A left/right tie returned
no diagnosis. All 30 tests, production build and Chromium checks passed, including
a 23 cm short block. Next, assess short-feed versus deep-feed recommendations.

## 9 · Select a drill from observed feeds

At f028626 six missed short serves suggested depth, and six clean one-shot wins
suggested touch. Three regression tests failed. Capture the first near-side
bounce depth for each feed, require repeated short-feed misses before suggesting
touch and suppress advice with insufficient evidence. The revised traces returned
touch and no suggestion respectively. A third trace counted all 18 short feeds
without a miss and suggested switching. All 33 tests, build and browser fixture
passed. Next, replay a native trace to check observer assumptions.

## 10 · Validate against real native trajectories

Combined read-only native sources in an isolated fixture. Tested engine cb1ad35,
ball c132d71, paddle e0a4351, biomechanics b5911dd, AI 4252015, match c0eea4b
and contracts f2385f6. No sibling code is committed here. In 19,305 rallies
2,796 first returns landed. Only 49 reached the 48 cm touch zone. The new
68 cm opening block admits 435 while keeping 48 cm for confirmation.
Centre serves produced four left targets, rightward serves 293. Offer serve
setup cues and keep the same physical target. No pending returns at 800 ticks.
The neutral rerun matched byte for byte. All 35 tests, build and browser fixture
passed. Next, evaluate the gap between landing on an edge and the reported
ball centre, using table events rather than inferring legality.

## 11 · Edge contact and exchange tempo

At d8cf039 confirmed edge contacts 3 mm beyond an end line scored outside.
Project verified ball centres onto the physical surface within one radius.
The sweep recovered six depth hits, one touch hit, and eighteen corner hits
across both corner projections. No new landings and no interior margins changed.
Added an exchange interval report. 14,547 first opposing contact pairs were
111–132 ticks apart, consistent with the approximate 0.4–0.7 s observed sample.
36 tests and build passed. In an isolated release build of the cycle 10 native
peers, architecture f2385f6, controls 4b18032 and design, Chromium at 1280×720
and 390×844 used Space to serve. Both registered one actual WASM point and one
miss in the app's design session with no page errors. Physical gamepad feel remains
unverified. Next, exercise the same entry after a real reset and successful swing.

## 12 · Reset session evidence without losing mastery

At 4235b97 a completed match ignored subsequent points and an abandoned return
became a false miss after a restart. Three new tests failed. Reset the working
sample on event-clock rewind or the first new serve after match end. Retain
settings and earned skills. All 39 tests and both standalone and integrated
builds passed. The integrated bundle has a Vite chunk-size warning at 503 kB.
The new Python browser fixture passed on both cycle 11 viewports. It registered
the Space serve, then two independent one-point resets. An isolated WASM swing
at tick 399 contacted at 425 and landed on target at 530. No old miss carried
over. Next, verify whether each keyboard stroke has a usable timing window.

## 13 · Tie tactical review to real contact evidence

At f3fcff8 the opportunity calculator still required a caller to supply all
measurements. Four new tests failed. Connect it to observed paddle pairs and
requested target geometry, omitting advice when either contact is missing.
43 tests, build, native replay and both integrated browser sizes passed.
The new controls-to-WASM fixture completed all 2,232 attempts on the cycle 11
peers. For this low opening, loop landings improved from 1/372 to 44/372 with
the existing spin trim. This is a tuning lead, not a global controls change.
Next, validate fresh-session behaviour against the newer pause and restart hooks.

## 14 · Clear the menu restart before the next serve

With architecture 09a1d75, controls a4facae, UI 7c222e5, engine 6c8228f and
the other cycle 10 native peers, a real menu restart retained one stale point
at tick 64. Check the frame clock as well as event ticks. Both viewports now
keep the point during pause and clear it when the new match loads. The browser
fixture supports `--menu`. 44 tests passed. Standalone and isolated integrated
builds passed, with a 523 kB Vite bundle warning in the latter. The 2,232-stroke
calibration reproduced the prior loop result on the updated peers. Next, check
whether settings and results survive a full arena replacement.

## 15 · Transfer earned progress between arenas

At deaf2e0 arena replacement lost earned skills. Add a versioned record of
completed cards and validate it fully before restoring. No external persistence
is assumed. All 46 tests and production build passed. On the cycle 14 browser
fixture, 20 separately reset WASM returns replayed on a continuous event clock
produced two perfect depth blocks. A new arena restored mastery from 126 bytes
with no active block. Invalid records left existing data unchanged. Next, check
old and malformed records against all difficulty and skill combinations.

## 16 · Reject impossible restored records

At f4256f2 field validation accepted 58 impossible histories out of 1,320
candidate combinations. Enumerate all reachable summary states for the first
five blocks per drill. Reject impossible single-block histories and mastery
streaks missing the required prior pair. All 1,320 classifications now agree
with the event model. Nine skill cards round-trip across three difficulties.
48 tests, production build and the 20-return WASM transfer passed. Next, check
whether menu guidance can be read independently of the active rally.

## 17 · Separate live cues from menus

At 463c16f a UI consumer had to infer when it was safe to show the data from
read(). Added a phase-aware coaching() selector. All 52 tests and both builds
passed. Chromium measured nine combinations of ready, rally and point across
three guidance modes in the integrated app. Only live practice returned target
geometry. Between-points guidance suppressed the rally cue. Quiet mode returned
zero cues. These are API checks. The menu still needs a practice selector from
the UI host. Next, evaluate practice pressure and input consistency under more
than one return pattern.

## Receive analysis 1 · Follow the incoming flight direction

The earlier design captured depth and contact time but could not compare spin
across diagonal feeds. Added a post-bounce snapshot reader. A sweep of 355
angle and spin pairs recovered the component perpendicular to horizontal
flight and ignored rotation about the travel direction. An integrated WASM
trial repeated seven serve durations across 2,100 attempts on the cycle 14
peers. All 2,100 yielded measurements, with 107.09–116.83 rad/s topspin
and 5.02–5.11 m/s speed. These are seven openings, not independent feeds.
54 tests and production build passed. Next, associate a single reading with each
return and reject stale snapshot data.

## Receive analysis 2 · Attribute one reading per attempt

Associate the first near-side bounce with the resolved return. Ignore the
local service bounce, incomplete attempts, lets and missing snapshots. A
second near bounce cannot replace the first. New tests verified retained
110 rad/s against a later −90 rad/s reading and no carry-over after a let.
All 56 tests and build passed. The 2,232-attempt integrated keyboard sweep
produced a final receive reading for every trial with unchanged outcomes.
Next, present a concise post-block breakdown without projecting spin during play.

## Receive analysis 3 · Distinguish a miss from imprecise placement

Last-attempt readings could not explain patterns across the block. Added a
post-block split by measured rotation relative to speed. Count attempts,
landed returns and targets separately. A ten-ball fixture with one missing
snapshot reported five topspin and four backspin attempts. A Chromium WASM
replay correctly ignored all mismatched event timestamps. On a consistent
clock it reported ten measured topspin feeds and ten targets. All 58 tests
and build passed. Next, test whether realistic openings support useful advice
without drawing conclusions from one or two samples.

## Receive analysis 4 · Require repeated faults before giving spin advice

Generic fault feedback ignored repeated spin patterns. Issue a targeted cue
only if the block failed, faults dominate the error breakdown and one clear
spin family has at least four measured attempts, at least three faults, at
least 50% faults and a strict majority of all stroke faults. Whiffs, ties and
sparse samples suppress it. A Chromium WASM ten-fault block returned the
topspin cue. With seven serve durations, normal loop landings totalled 32/420
and reduced spin 104/420. Each of the seven setups improved. This supports an
optional cue on these feeds rather than a physics change. Run
`node tests/design/strokes.mjs --vary-serve` after integration. 60 tests and
build passed. Next, audit whether mixed axes and same-tick events leak advice.

## Receive analysis 5 · Keep ambiguous spin out of coaching

Two tests exposed a same-tick bounce and paddle response counted as a clean
spin reading, and non-finite ratios from extreme input. Suppress ambiguous
readings without changing the target result. Ten mixed-axis faults gave no
single-axis cue. 63 tests, build and Chromium WASM checks passed. Ten actual
topspin faults produced the expected cue and ten target hits retained mastery.
Next, verify compatibility with the newly integrated departments on main.

## Receive analysis 6 · Recheck against a changed engine

Rebuilt a temporary integration from cf14115 plus engine e7eff58, AI b671ec5,
animation f1040a0, lighting 0c6defe, arena 9667abd, characters ea60df3,
cloth eecdf19, broadcast 2d26989 and performance 8e5ff51. The previous loop
advantage vanished. Both spin settings landed 85/420 across seven setups.
Changed the cue to ask players to compare a compact block with their usual
return. No forced spin adjustment. Browser probes now compare the measured
outcome with the actual contact sequence. A static paddle fault and an
off-target legal return replaced the previous miss and target. The first
30-second smoke timed out under software WebGL. With a 90-second point
budget, Chromium passed keyboard serve, pause, menu restart and both WASM
replays at 1280×720 and 390×844. Wide software rendering sometimes exceeded
1.4 seconds per frame. This does not verify hardware frame rates.
All 63 design tests and 218 tests in the full integration passed. Vite flagged
the 717 kB bundle. Next, compare paired depth-control outcomes across strokes.

## Placement update 1 · Isolate aim from power

Generic advice to carry or soften the return left players guessing which input
to change. Added a controlled WASM comparison and a cue to test depth aim while
holding the swing steady. Among 660 matched inputs, 133 landed at all three
depths. Deep beat short for distance in 129 sets with a 32.51 cm median gain.
Short landed more often overall (211 vs 192). No guarantee of a legal return.
63 design and 218 integration tests passed plus build and 4,212 keyboard
trials. Next, correct the switch serve hint after retesting opening angles.

## Placement update 2 · Keep serve instruction independent of return angles

The old recommendation to serve right for the left target went from 296 hits
to zero in 6,435 trials at X = 0.5. On the keyboard at X = 0.88, only 51 of
1,860 setups hit the left target against 98 with a neutral serve. Removed the
fixed direction and named the recovery target instead. Both mirrored cues are
tested. 63 standalone and 218 integration tests passed plus both builds.
Among 5,580 keyboard trials, 36 ended without a scored attempt. One trace
showed a near blade contact at tick 383 before the first bounce, then an
immediate point loss. Next, distinguish these interruptions from a timeout.

## Placement update 3 · Identify losses before the bounce

Of 36 unscored points on the long neutral serve, 33 ended with a near blade
over the table before the bounce and an immediate official point for the
opponent. Added a between-point cue without charging a placement attempt.
Three blade positions inside the end-line uncertainty region (1.351 to
1.355 m from net) received no cue. Resolved attempts now stop the keyboard
benchmark before a later stroke can replace the first review. Verified with
9,792 WASM trials, 68 design and 223 integrated tests and both builds.
Software WebGL timed out clicking Restart after the point was measured.
Changed the menu check to keyboard navigation with explicit focus checks.
Next, verify that path and measure advice on complete native matches.

## Difficulty calibration 1 · Replace guessed differences with native outcomes

Keyboard restart and both WASM replays passed at 1280×720 and 390×844
on 29a7d7b. The earlier synthetic probability tests did not exercise an
opponent. Added a second C++ player in an isolated fixture, checked all
three profiles and replayed the contact streams through the session.
Across 72 native matches, 49,045 events included 5,272 official points.
All totals agreed. There were 10 changes across 48 unequal matches, zero
reversed and zero across 24 equal matches. Next, test whether repeated
complete matches can reveal persistent imbalances without mid-match changes.

## Difficulty calibration 2 · Retain completed rematches

A steady 30/50 point advantage could never prompt a change after three
identical matches. Pool at most two previous complete matches with the
current result, excluding incomplete restarts. A fresh configuration
breaks the series. 70 tests and build passed. On the same 72 native traces
with `--rematch`, 22 of 48 unequal matches prompted a change, up from ten,
with no reversed suggestions and none on equal levels. Next, test what
happens when a player turns a losing run around.

## Difficulty calibration 3 · Respect a turnaround

Two new traces exposed advice to lower difficulty immediately after a win.
Require agreement from the pooled sample, the latest official winner and
the latest point margin. In a 12/60, 12/60, 36/60 sequence the third
match no longer suggests club. All 72 tests and the build passed.
The native series now gives 21 changes across 48 unequal matches, zero
reversed and zero among 24 equal matches. Next, measure false alarms over
repeated rematches and check whether advice recurs too often.

## Difficulty calibration 4 · Avoid repeating suggestions

In 1,024 eight-match sessions at 50% point chance, 170 saw a suggestion.
At 65%, 6,358 suggestions repeated immediately and one underdog result
(17 of 50 points) reversed the advice. Skip one complete rematch after
a suggestion and require z = 2.576. Balanced sessions with prompts dropped
to 79. All 1,024 stronger sessions got advice in the correct direction.
Adjacent repeats and reversed suggestions both fell to zero. The native
sweep gave nine prompts in 48 unequal matches, down from 21 before
the cooldown. None on equal levels. 74 tests and build passed. Next,
check persistence under repeated identical replays and a second seed.

## Difficulty calibration 5 · Reject duplicated match evidence

Replaying the same 31/50 at identical point ticks inflated the pooled sample
to 62/100. Store at most two previous sequences of 256 point ticks and winners.
Five replays now leave the sample at 31/50. Independent seed 2345444 gave
85/1,024 balanced sessions with prompts and all 1,024 sessions at each
skew (35% or 65%) in the expected direction. Zero consecutive prompts.
All 76 design tests passed. A fresh isolated release on 0b0176b plus
engine a7753ba and AI 32eb579 passed 472 tests with one skipped. Its
5,446-point native benchmark gave three changes on rematches versus none
on single matches, all in the intended direction. Suppressed unrelated
Vite dependency scans in the offline fixtures after shutdown warnings.
Next, measure short service reception via live input and physical bounces.

## Service review 1 · Reproduce the CPU vulnerability

This build combines 0b0176b, engine a7753ba and AI 32eb579. A no-input
probe over 512 odd seeds found no CPU serve inside 48 cm. The near-side
player's controls told a different story. Added a WASM benchmark through
PlayerInput, commandFor and the live design hook. With 16 even seeds,
four holds, three lateral aims and three trims per depth, short aim
produced only 28 legal CPU replies in 576 serves, neutral 417 and deep
305. The CPU contacted all 576 short deliveries. None of 384 flat or
topspin short deliveries came back. All 1,728 official results agreed
with the adapter. Next, check controller parity and distinguish command
depth from actual bounce position. The AI and physics departments own
the response.

## Service review 2 · Compare controller reports and actual bounce depth

Aiming short was not the same as landing short. Only 416 of 576 short
commands landed within 68 cm, and none of those 416 came back. Beyond
that line 750 of 1,312 came back. Added standard gamepad reports through
gamepadReader. Commands matched the keyboard for all 108 combinations
of placement, trim and charge. This verifies simulated hardware reports
only. Next, capture measured service patterns and legal replies in matches.

## Service review 3 · Track actual replies in the match adapter

Added separate near and far service bands. A reply requires a receiver
paddle and a bounce back on the server's half. A let clears the sample.
Passed 78 tests, build and 1,728 WASM comparisons of measured bounce,
reply and point. The integrated browser originally timed out waiting
90 seconds at 1280×720 under software rendering. At 640×360 the new
post-point menu placed a review button after Restart, breaking a fixed
position assumption. Search by keyboard focus instead. Chromium passed
at 640×360 and 390×844, short aim plus Space, pause, confirmed restart
and WASM replays. Both short serves won without a legal reply. The idle
replay missed, and the commanded stroke landed outside its target.
Next, check whether a repeated opening can distort a difficulty suggestion.

## Service review 4 · Separate opening wins from rally skill

A synthetic match split evenly on the other player's serve still suggested
elite after 20 unanswered close serves. A mirrored trace suggested club.
Added a full-match check to withhold changes where these points alone
account for the advantage. Both tests now pass. Strong results elsewhere
still allow a change. 81 tests, build, 1,728 WASM openings and 72 native
matches passed. A pilot with four short-service matches won every service
point. Two of the four still suggested elite on small remaining samples.
Next, check uncertainty after separating those points and prevent their
reuse in rematch advice.

## Service review 5 · Check remaining points and subsequent matches

A 12/20 lead outside an unanswered serve pattern still triggered a change.
Require sufficient evidence from remaining points, then exclude narrowly
serve-driven results from rematch pooling. The new full WASM benchmark
compares four seeds, a tap serve and a 60 ms block triggered 35 ticks
after each incoming bounce. Short aim won all 86 service points and four
matches 3–0. Neutral aim won 68/154 service points. Stronger difficulty
prompts after short service fell from two to zero. No score changed.
All 82 design tests, both builds, 1,728 serve checks, eight full WASM
matches, 72 native matches and compact Chromium at both sizes passed.
478 integrated tests passed. The separate optional AUDIO_NATIVE=1 test
failed on a footstep tick mismatch in tests/audio/native.test.ts.
Next, recalibrate practice reachability against the new CPU and contacts.

## Practice calibration 1 · Measure the receive against new opponents

The tap-serve sweep had one recurring opening. Added a separate receiver
benchmark through the controls and WASM using 16 odd seeds, five strokes,
three lateral aims, three depths and nine timing offsets. All 6,480
attempts resolved. Touch hit 556 times. Freeze the best fixed command per
target before evaluating 80 further seeds. Depth hit 50, touch 42, precision
39, left 20 and right 42. Both corners selected the same control. Next,
test whether a fixed command can earn switch mastery on varied feeds.

## Practice calibration 2 · Require a redirected stroke

The same fixed short block produced back-to-back switch passes in 32 of
301 overlapping twenty-feed windows from the left and 39 from the right.
Ten straight replies to feeds already in the requested lane also passed.
Require one target hit from the centre or opposite side with at least
19 cm lateral displacement. Update saved record validation since ten
target hits can now still fail. Both fixed-input counts fell to zero,
83 tests and build passed. Next, verify success is reachable using
different commands selected from visible feed information.

## Practice calibration 3 · Test active redirection

Added an adaptive benchmark. It chooses the return using the requested
target and the side of the server's first bounce. The player sees the
new condition in the drill criteria and live guidance until achieved.
Over 301 overlapping windows per hand, this strategy earned paired
passes 49 times starting left and 51 starting right. A fixed block earned
none. 84 tests and build passed. Next, prevent repeated unanswered serves
from leaving the player without practice feedback.

## Practice calibration 4 · Explain a point without a feed

Winning with a short serve left the target unchanged without explaining
why. A measured serve with no legal reply now explains that the target
remains live. A repeated unanswered short delivery suggests a deeper
serve to start the rally. Lets and opposing service faults do not qualify.
Two regression tests initially failed, then all 86 tests and build passed.
Verified the practice and match hooks together on 1,728 keyboard openings.
Next, test the practice session at the page entry point after a restart.

## Practice calibration 5 · Confirm readiness on live restart

The first browser run had to infer service availability from English text.
Added a host-facing canServe field independent of coaching visibility.
The first readiness regression failed, then all 87 design tests and both
builds passed. At 640×360 and 390×844 the page accepted short aim plus
Space, keyboard pause and restart. After programmatic drill selection,
two further real keyboard serves produced the expected first and repeat
feedback and preserved the target. Both WASM replays matched. The isolated
integration passed 483 tests with one optional native audio check skipped.
Next, examine robustness of these block outcomes under input timing variation.

## Contact timing 1 · Compare release offsets with physical contacts

A fresh overlay of 0b0176b, a7753ba and 32eb579 plus controls 0aa1013
and audio 9b0cdc4 passed all 517 tests, including native audio. Added
bounceToContactMs and a release-delay experiment with the recompiled
WASM. All 88 design tests and build passed. Across 80 evaluation seeds,
an extra eight ticks (33.3 ms) changed touch hits from 42 to 3, precision
from 39 to zero and depth from 50 to 30. The 42 original touch hits
landed after a measured 217 ms between bounce and blade. Never infer
a human reaction time from that interval. Next, compare successful and
faulted returns only for similar feeds.

## Contact timing 2 · Compare like feeds

A timing difference between left and right feeds can reflect positioning.
Only compare one lane, spin family and service or rally context. Require
three targets, three faults, non-overlapping groups and at least four ticks
between medians. Exclude switch, missing data and large placement or speed
spreads. Three tests initially failed, then all 91 tests and build passed.
Artificial gaps of eight ticks in either direction recovered 33 ms. A
single tick or different lanes produced no cue. Next, check actual native
feeds for misleading or missed comparisons.

## Contact timing 3 · Check comparison specificity

A fixed delay can consistently miss, but cannot show a within-block
timing difference alone. Replay the same 320 real CPU openings with
normal, delayed and alternating short blocks. In each fixed set none
of the 311 overlapping blocks showed a timing cue. In the alternating set
32 showed later contact on faults, none earlier. Added regression limits
and retained the observed bounce snapshots. Next, check the four-tick
boundary in both directions.

## Contact timing 4 · Remove rounding asymmetry

A four-tick lead at a 52-tick baseline gave no cue, while the same delay
reported 17 ms. Compare in integer simulation ticks. Convert only the
reported median difference to milliseconds. Checked 94 baseline values,
both directions and both three- and four-tick gaps. All 376 blocks now
respect the boundary. Next, measure robustness to contradictory samples
and verify the cue through the integrated session.

## Contact timing 5 · Keep conflicting spin out of comparisons

Opposite directions of sidespin produced a false cue despite their
different blade requirements. Limit the range of each signed spin ratio
to 0.20 within a group. One new test failed before the change. All 93
design tests, the full 523-test overlay and builds passed afterwards.
The integrated check initially assumed every trace ended in a rally,
but some ended on official points with a valid review. Test the actual
phase. No cues in either set of 311 fixed-release blocks, and 32 later
comparisons with no earlier comparisons in the alternating set. Next,
revalidate after the integration merge and share the measured findings.

## Service and stroke validation 1 · Real input order

On a079f7d the previous stroke probe failed at the first nonzero service
hold. It moved the input clock back to zero. Use the real keyboard bindings
and release each chord in order on one monotonic clock. The complete
10,632-trial sweep passed. Deeper aim moved 67 of 72 matched legal triples
farther, with median displacement 31.37 cm. All 465 rightward tap openings
lacked a playable feed. Next, investigate the 176 unreturned deep backspin
deliveries in 192 observed openings.

## Service and stroke validation 2 · Longer delivery

On main a079f7d the CPU contacted all 416 close bounces but legally
returned none. An additional deep backspin probe with ArrowUp, Q and
a Space tap won 86/86 service points over seeds 0–3. The review had
suggested elite on all four. Now check the two landing bands separately
and tailor the instruction to the winning band. Both directions of the
longer-serve regression passed. 95 design tests passed. No promotion
in any of those four matches. Next, test alternating delivery lengths.

## Service and stroke validation 3 · Alternating depths

Three of five mixed-service cases missed some unanswered wins. Assess
both bands together when the pattern spans the table. All 30 match
tests passed. Alternating the two commands in WASM won 86/86 service
points on the same seeds. No elite suggestions. Neutral backspin instead
lost all 89 service points and gave four club suggestions. Next, count
where the neutral backspin rallies actually break down.

## Service and stroke validation 4 · Third ball

The first reply alone could not distinguish immediate breakdown from
a later rally loss. Track the server's next stroke and require a legal
bounce on the receiver's half. Both mirrored regression cases passed
with 32 match tests. In the neutral backspin set, the CPU returned all
89 serves. The fixed block landed zero third balls and received four
club suggestions. In the neutral flat set, 90 replies led to 90 third-ball
losses out of 168 serves. Next, isolate concentrated third-ball losses
from evidence of a skill gap elsewhere.

## Service and stroke validation 5 · Recovery before difficulty

Two mirrored regressions failed before separating third-ball breakdowns.
For at least eight such losses and a share of at least 80% of deliveries,
check whether the winner still has a convincing advantage elsewhere.
Offer recovery practice and clear the biased rematch sample when that
evidence is weak. All four neutral backspin matches now get a cue in
place of a club suggestion. TypeScript and all 104 design tests passed.
Over 72 native matches the review matched 5,507 official points and gave
four advice prompts, all in the expected direction. No equal pairing
prompted a change. Next, recheck the integrated keyboard navigation
after the new tournament menu joined main.

## Service and stroke validation 6 · Practice from the integrated menu

The tournament menu can arrange actions in two columns, so repeated
ArrowDown stayed in the column opposite Restart. Tab now walks both
columns in the browser test. A new test also showed a second longer
unanswered serve repeated the initial cue. Suggest a neutral serve.
The failing test now passes among 105 design tests. At 640×360 and
390×844 the Vite app accepted a keyboard serve, pause, restart and two
more keyboard serves after practice selection through the host API.
Both matched native replay checks passed. The practice picker is still
a UI integration task.

Built native and WebAssembly release on main a079f7d. Peak difference
was zero in 2,400 parity frames. QA_RELEASE=1 gave 678 passes and three
skips. An additional AUDIO_NATIVE=1 run failed at the gait comparison.
The isolated native, audio, contract and test files from unmodified
a079f7d produced the same mismatch without design code. No audio files
changed here. Next, measure attainable intermediate challenges between
a first attempt and full mastery in normal match sequences.

## Practice milestones 1 · Normal match sequences

The receive tests show deliberate placements are possible, but ordinary
rallies may offer little feedback on the way to a first pass. Replay all
72 native CPU match traces separately for each drill. Start the next block
at the point boundary. Out of 600 completed blocks per drill there were
five depth passes, zero touch and one switch. Only 70 of 528 repeat touch
blocks beat an earlier personal best. All counts and error partitions
matched. These CPU policies do not aim for the drill. Treat the results
as incidental performance. Next, test intermediate milestones without
changing any pass or mastery threshold.

## Practice milestones 2 · Separate short goals from passes

Four failing tests exposed the absence of a smaller goal before a first
pass. Add a per-level, per-drill target of three for depth, two for touch
and one for switch. Advance with a new best and freeze the target for
the entire block. Confirmation and mastery use the full criterion only.
All 109 tests passed. In early seeds 65/266 depth, 54/295 touch and 61/254
switch milestones were reached. A single exceptional score can leave the
next milestone out of reach. Next, measure adaptation after several weak
blocks while retaining personal best and mastery.

## Practice milestones 3 · Recovery after a personal best

One 6/10 depth result followed by two 1/10 blocks prevented a smaller
milestone. Set the goal one above the median of the last three build
scores, using the better score while fewer than three exist. Keep this
small history local to the arena. A valid profile restore clears it and
a failed restore changes nothing. Confirmation scores never affect a
wider target. All 111 tests passed. Later-seed milestone reach rose to
119/291 depth, 97/298 touch and 102/299 switch. Full pass counts held.
Next, check whether incidental straight blocks earn switch milestones.

## Practice milestones 4 · Demonstrate direction

Thirteen of 200 switch milestones came entirely from straight replies.
Require at least one measured redirection for a switch milestone too.
Preserve the raw score and personal best but stop straight-only blocks
from raising the next goal. A ten-hit straight block and a redirected
first target both passed their new checks. Over 600 switch blocks, 205
milestones were reached and none lacked a redirection. The one full
pass remained intact. All 111 tests passed. Next, make this progress
readable between points while respecting coaching visibility.

## Practice milestones 5 · Between-point feedback

The first four changes exposed progress only to telemetry. Add an optional
progress line alongside the main coaching instruction between points.
Quiet mode, rallies, full passes and urgent cues keep priority. Two new
tests failed before wiring the line. TypeScript and 113 design tests
passed. The 640×360 and 390×844 Vite workflows both preserved the first
switch milestone across two unanswered keyboard serves following a menu
restart and API drill selection. A further trace inspection found 946
of 13,337 incomplete-block prompts displayed an unreachable milestone.
Next, account for the exact remaining opportunities.

## Practice milestones 6 · Reachability after a miss

A perfect finish was already insufficient for 946 live prompts.
Count remaining feeds, alternating lanes, possible links and pending
redirection. Give a next-return cue after a milestone becomes impossible
and suppress unreachable pass goals. The two new tests failed before the
change. TypeScript and 115 design tests now pass. The switch calculation
matched all 4,094 target/miss prefixes across both hands with redirected
hits. All 946 observed prompts now give the remaining count. Next, check
multiple blocks and profile restore in a single running WASM match.

## Practice milestones 7 · Keep the live server between blocks

Reconfiguring the module after a block temporarily hid readiness in 14
cases over 16 native seeds. Add continuePractice for completed blocks
between points. Preserve the last frame, settings and active match.
Reject duplicate requests and requests during a rally or after the match.
The same 606 points and 47 completed blocks gave identical scores and zero
readiness errors. All 117 design tests passed. Both compact browser sizes
also replayed three WASM blocks in 38 points and restored their records.
Next, retest the current peer engine and opponent against the same probes.

## Practice milestones 8 · Diagnose rejected native samples

The longer match fixture stopped without identifying the pairing or tick
on a combined candidate. Add failure diagnostics with seed, profiles,
score, position and velocity. The baseline a079f7d rerun still produced
byte-identical events over all 72 matches. Combining engine e78884f and
AI 5e761b6 returned 402/432 close serves and passed the receiving benchmark.
But a club/club seed 0 match rejected tick 56,373 at 10–7. Both compilers
agreed. A detached diagnostic observed eight alternating paddle/table pairs
in that tick. Adding paddle e3cf237 and then ball 2ffe2fc with match 4e87200
reproduced the stop. Both individual branches alone completed that seed.
Reported the combination in the integration review. Next, measure which
third-ball options lead to sustained returns on the revised CPU.

## Third-ball feedback 1 · Deliberate control comparison

The previous service series probed one fixed block. Compare all five
mapped strokes on three flat or backspin openings with four post-bounce
delays and 16 seeds. All 960 openings resolved on both builds. Short
and deep-cut taps gave no return against a079f7d in these seeds. On the
engine e78884f plus AI 5e761b6 candidate, 260 playable short trials all
faulted despite the change of stroke. The neutral opening gave five
legal blocks and seven legal pushes out of 64 attempts each. Next,
check whether apparent strokes were actually triggered before contact.

## Third-ball feedback 2 · Contact order

An apparent failure at a delayed trigger could be a prior passive
contact. Count pre-command contacts and measure elapsed ticks from
the receiving bounce and from the CPU stroke to the next player contact.
On a079f7d all 160 neutral contacts followed the command. On the combined
candidate all 260 short-service contacts followed it, landing 32 to 62
ticks after the near bounce and 121 to 158 after the CPU stroke.
Next, separate misses, net contacts and own-half landings before choosing
a cue.

## Third-ball feedback 3 · Separate the cause

Repeated third-ball failures looked identical in the match review.
Classify the failed stroke from observed contacts. Distinguish misses,
own-side bounces, net clips and unresolved other cases. Require a strict
majority to label a pattern. Four new cases failed before implementation,
then all 38 match tests passed. All 20 full matches per build preserved
the loss totals. On the combined candidate 209 of 260 failed short-serve
follow-ups bounced on the player's own half without touching the net.
Next, check whether changes to stroke, effort and timing can avoid it.

## Third-ball feedback 4 · Vary depth, hold and delay

Sweep 360 combinations on eight opening seeds. Keep another 80 seeds
for comparison. The baseline offered no playable replies to a short
tap. On the engine/AI candidate, a deeper block held for 120 ms and
released 30 ticks after the near bounce landed one of seven calibration
feeds. On 69 unseen playable feeds it landed 15 compared with zero
for a neutral block held for 60 ms and released on tick 35. This
comparison changes three variables together. Next, isolate them and
check the real keyboard timing before offering advice.

## Third-ball feedback 5 · Paired keyboard gestures

The selected hold, depth and trigger were confounded. Test all eight
combinations using a keyboard press and release on their actual simulation
timeline across 80 new seeds. On the peer combination, 69 playable
replies per setting produced zero early contacts. At 120 ms hold and a
30-tick delay, deeper aim landed 18 returns versus zero with neutral aim.
At the same depth and delay, a 60 ms hold landed 14. At deep aim and a
120 ms hold, waiting another five ticks reduced the count to five. The
baseline supplied no short feeds, so suppress selection if calibration
gives no successes. Next, deliver the targeted cue and verify its limits.

## Third-ball feedback 6 · Prompt only for observed losses

The review still gave the same generic cue for net contacts and own-side
bounces. Two tests failed before adding cause-specific feedback. Offer
an earlier block with deeper aim for repeated own-side bounces. Distinguish
net, miss and unclear patterns, and preserve receiving-side perspective.
A tied net and own-side split stays general. A legal net clip remains a
success. TypeScript, 122 design tests and both sets of 20 full WASM service
matches passed. Next, inspect tactical pressure recommendations under
different shot choices against identical incoming feeds.

## Shot choice 1 · Matched openings

The analytic opportunity test varied height and timing independently.
Compare the same native opening with ten stroke and hold combinations.
In 3,200 trials on each build, all 2,467 contact reviews on a079f7d
recommended drive, as did all 2,345 on the combined engine and AI
candidate. In the candidate, the block hit 70 central depth targets
in 470 contacts and the drive hit 21 in 469. Next, inspect whether
the contact geometry and incoming flight distinguish these opportunities.

## Shot choice 2 · Inspect the actual contact range

Add optional per-contact export under the ignored build directory.
The observed contact height relative to the cord ranged from −4.9 to
5.4 cm on a079f7d and 0.2 to 5.9 cm on the peer pair. All 683 contacts
at least 200 ms past the bounce on a079f7d missed the central depth
target. In the peer set below 3 cm the drive struck zero targets in
208 contacts and blocks struck 22 in 233. These are recorded choices
with different contact times, so avoid causal claims. Next, temper
low-ball advice without turning ordinary exchanges into finishing chances.

## Shot choice 3 · Allow extra clearance against topspin

A low contact against measured topspin still returned the same drive
advice as a high unladen contact. Scale the clearance needed for both
attacking options by the observed topspin ratio, adding up to 9 cm.
Keep the original model for missing data or light spin. The new test
failed first and all six balance tests passed afterwards. On d6e9485
the sweep now gave 794 contain and 1,615 drive observations. These
are coaching categories rather than predicted outcomes. Next, check
new openings and ensure snapshot ordering cannot contaminate the cue.

## Shot choice 4 · Between-point coaching

Players could not see the reason for extra caution on low returns. After a fault, provide a compact block cue only when measured topspin changes the tactical choice. Keep the cue out of live rallies, reviews and serve setup. The loaded case failed before the change. All 128 design tests and type checking now pass, including light, same-tick, stale and disabled cases. Next recheck switch reachability on the integrated serves.

## Integrated serves 1 · Switch calibration

At 956c56e the earlier keyboard comparison produced zero consecutive left passes in 301 windows. Keep the drill, target and gate unchanged. Include eight-tick taps alongside the original 14 ticks and break ties on 48 additional feeds. On 320 fresh seeds the adaptive policy achieved 30 and 31 two-pass windows out of 301 per hand, against zero for fixed play. Of 933 timing blocks, 11 alternating blocks received the expected correction and neither fixed timing produced one. Next verify that keyboard short aim actually lands close in the browser.

## Integrated serves 2 · Parallel playtests

Concurrent Vite test runners competed for port 24678. Turn off the unused WebSocket server in every design replay. Ran the challenge and rematch tests together. They produced identical numeric tables for 72 matches, 5,263 points and 2,970 practice blocks with no server error. All 12 difficulty suggestions followed the ordered pairing and none appeared for equal pairings. Next require real short service placement in Chromium.

## Integrated serves 3 · Browser bounce check

An Arrow Down tap on the wide app produced a longer bounce that the former either-band check accepted. Add topspin, which placed all 192 deliveries in the calibrated close band across held durations and lateral targets. Require an actual close opening bounce. Chromium at 640×360 and 390×844 recorded a close serve, a legal reply and a playable practice feed after keyboard restart. In each private engine replay the three depth scores were 2, 2 and 6 at points 8, 18 and 28 with zero stale readiness. Selection still uses the session API. Next check the release and the difficulty review after a one-sided loss.

## Difficulty 1 · Split service roles

PR #96 release validation passed on 37cd949 with 885 release QA tests and three skips. The production browser checked desktop, portrait, pause and restart. The old service comparison showed only overall scores. Add --pressure to measure 16 seeds per service choice and score receiving points independently. On 80 WASM matches the stationary player lost every match 0–3. Of 25 with concentrated third-ball losses and a strong separate deficit on receive, 21 withheld a lower-level suggestion. Next test a conservative independent receiving check.

## Difficulty 2 · Check the opposite role

The opening guard blocked 21 strong receiving deficits because removing third-ball losses left fewer than 20 points. Require 16 or more official receiving points, a deficit larger than 2.576 times the square root of their count, and agreement between the current and pooled result. This can only offer one lower step. All 47 match tests passed after four failed before the change. Replaying 80 WASM matches gave 72 lower suggestions instead of 51 and none higher. All 25 broad deficits were recognized. The 72 native rematch results matched byte for byte. Next measure false suggestions with a controlled single weakness.

## Difficulty 3 · Isolate service weakness

The WASM block sweep contained no balanced opponents. Add a fixed-seed best-of-five stopping-rule test with official service alternation. One side always loses their service point before a legal third ball. With 50% chance on receive there were four lower and ten higher suggestions over 1,024 matches per side, below the 5% ceiling. With 15% chance on receive the counts were 755 lower and only 33 higher. All four tests passed with zero wrong directions. Next require evidence of productive exchanges before addressing the promotion gap.

## Difficulty 4 · Corroborate promotion

The previous rule only recognized short samples in one direction. Check both roles with a conservative margin. For promotion only count wins on serve after a legal reply and a legal third ball, against the total service count. Three tests failed before the change. All 57 match and pressure checks passed. The strong deficit pair now yielded 755 and 772 suggestions, up from 755 and 33, while the balanced pair stayed below 1.4% in both directions. Native results for the 72 matches did not change. Next check whether two distinct opening patterns can defeat each other’s guards.

## Difficulty 5 · Paired opening bias

A 33–5 result made of 16 unanswered serves and 17 failed third balls triggered a change for either winner. Each pattern was incorrectly supporting the other. Exclude the two disjoint groups of opening wins together. Both cases now retain practice advice and no level suggestion. The 148 design tests and the unchanged native rematch table passed. Next check the user-facing reasons for a change after a concentrated loss.

## Difficulty 6 · Explain the recommendation

A lower suggestion removed all access to the third-ball correction. Provide a review with its own basis, wins, count, concise reason and optional practice focus. A pooled example shows 54/80 over two matches and a receiving case shows 2/18 while preserving the recovery cue. Two new tests failed before the change. All 57 match tests and type checking now pass. Next verify the counts inside an actual on-page WASM match.

## Difficulty 7 · End-to-end browser sample

The on-page practice fixture stopped before the match result. Observe the same events in a separate match session and finish with two block timings. Wide and portrait Chromium both showed a 66-point neutral result without advice and a 35-point loss with 2/17 on receive, Club as an option and a practice focus. Across 32 Node WASM sessions the checks covered 1,483 points and 96 blocks with zero stale readiness. Next check whether the short native seed list hides false or reversed suggestions.

## Difficulty 8 · Starting role and rematches

Eight seeds per pairing produced too few same-level matches to detect a rare suggestion. Add four independent series per pairing with real first-server checks and verify the winner, point margin, reported sample and prompt spacing. The new 288 matches produced 20,808 points. Rematches yielded 18 suggestions when starting on serve and 19 when starting on receive in unequal pairings, none reversed. There was one suggestion in 96 equal matches, with 87/214 points over three Elite matches. Independent match reviews produced 14 suggestions for unequal and zero for equal pairings. The original 72-match table was identical. Next independently check evidence on all 80 fixed-control pressure matches.

## Difficulty 9 · Held keyboard input

The old service sweep played isolated command packets with no preparation frames. Add --held to drive one PlayerInput over each match and independently check every receiving and point sample. Both 80-match runs ended in straight-game losses. With continuous 14-tick blocks there were 77 lower options and none higher. Isolated 60 ms blocks gave 72 lower and none higher. Identical serves and complete sample checks passed. Next separate the 1.67 ms duration difference from preparation to identify the cause.

## Difficulty 10 · Separate hold duration

The continuous and replay fixtures differed in hold time and preparation at once. Add a matched-duration command, assert physical release equality and compare every match record. With 14 ticks the two 80-match runs matched byte for byte at 377 wins in 3,017 points. Against the 60 ms replay 57 summaries and seven level prompts differed. One comparison withheld an option at 4/18 while granting it at 5/20. Next assess the discontinuity across 19 and 20 observations without changing the full-match confidence standard.

## Difficulty 11 · Consistent evidence across match lengths

A twentieth receive changed the rule even though performance had improved from 4/18 to 5/20. Apply the same 2.576 margin to the opposite role for all third-ball recommendations. The boundary regression now passes. All 151 design tests passed. At balanced receive the controlled trials went from 4 and 14 suggestions to 0 and 4 per 1,024. Severe deficits still yielded 729 and 745. All 288 native review rows stayed unchanged. The 80-match replays offered 71 lower options for 60 ms and 74 for 14 ticks without any higher. Next validate the release and recheck browser behavior before synchronization.

## Difficulty 12 · Stationary block asymmetry

A continuous control probe across seeds 16–31 won 528/714 points at full left and 4/532 at full right. Separate opening feeds, then hold each feed constant across five aims and four release delays. All 1,280 WASM trials checked actual keyboard commands against the configured margin and verified event-based outcomes. Of the 64 unique feeds 47 arrived on the right and 17 on the left. Releasing after 15 ticks gave 46 legal left-aim blocks, all from the right, and none at full right with 54 wide samples. The three other delays yielded 44/2, 39/5 and 5/1 legal left/right pairs. Next distinguish angles from upper-body reach with the same feeds.

## Difficulty 13 · Footwork and direction

A stationary experiment alone could not separate movement from aim. Add --steps to compare a lateral step to either side on the first tick after the bounce. Verify identical observations across the 3,840 WASM trials. At delay 25 with full right aim, movement left raised successful returns of left-side feeds from 1/17 to 10/17. Right-side feeds stayed at 1/47. The result is specific to this controlled timing and the current native profile. Desktop and portrait browser checks on the latest runtime still passed. Next compare behavior on the next integrated build.

## Difficulty 14 · Integrated checkpoint 8c8f392

The updated serve turned the fixed tick-399 replay into a fault and changed seed zero to a full-point explanation. Use six fixed timings and delayed releases on seeds zero and three. At 640×360 Chromium now confirmed all four result types and both evidence paths, including 6/39 match points and 2/19 receiving points. On the integrated build 372/384 close serves earned legal replies. The extended 288 native matches gave 40 aligned suggestions and zero equal-pair suggestions over 20,421 points. The 80 held-input matches and equal-duration replay matched exactly, with 70 lower options and no higher. Next verify portrait, the release and the published tree.
