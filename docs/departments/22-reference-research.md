# Department 22 · Reference research

## 01 · Frame integrity

The first risk was treating a nominal frame rate as a clock. Added a sequential decoder
with an interval histogram, cut candidates and per-frame CSV. Tested via both command
line modes using a generated, variable-cadence clip. Two tests pass. All 30 frames
appear in order, with 28 intervals of 40 ms and one of 60 ms, last PTS 1.18 s.
The only flagged cut was the scripted change at frame 25. No input name in JSON.

These figures are synthetic test evidence. Source decoding is pending private access.
No footage-derived calibration is claimed. Next, measure table perspective with
independent control points and bound sensitivity to corner annotation errors.

## 02 · Camera fit and independent reprojection

Baseline 103eb86 supplies right-handed SI coordinates and the net height. The
offline fit now emits a Three.js world matrix, vertical field of view, tape
landmarks and perturbation sensitivity. All four Python tests pass. The synthetic
Three.js round trip passed 0.001 px tolerance, and deliberately moving one tape
landmark by 8 px failed at 3 px as expected. A 128-trial ±1 px sensitivity run
gave a vertical field range of 22.85°–24.41° around the fixture's 23.64° value.
These numbers demonstrate sensitivity only. Initial frontend build passed, while
the baseline Vitest command found zero tests. Next, distinguish moving ball
candidates from static lines and explicitly represent gaps.

## 03 · Ball observations

Whole-frame change did not localize the ball. Added a temporal contrast and size
filter for selected shots. Five CLI and geometry tests pass. On the artificial
30-frame sequence, 25 of 26 eligible visible locations were recovered at zero
centroid error. The first frame and cut were excluded. Both hidden frames were
blank. At frame 12 a white marking split the ball into two competing components.
Next, test a narrowly constrained repair and challenge it with a second moving dot.

## 04 · Stripe crossing and distractors

The two frame-12 fragments measured 2 × 5 px each across a static 3 px stripe.
Added a separately labelled split observation only when a bright stripe extends
past both fragments in current and previous frames. Seven tests pass. Eligible
recovery rose from 25/26 to 26/26 on the lossless fixture, with two blanks still
preserved. Rejected distinct dot pairs at 8, 12 and 25 px separation and an
interrupted horizontal stripe. A separate FFmpeg H.264 CRF 27 transcode kept
26/26 locations below 0.28 px error, but its timestamp at frame 15 shifted
from 0.62 to 0.64 s. Use originals for timing. Next, propagate timing and landmark
uncertainty to stroke intervals and projected joint estimates.

## 05 · Timing and pose uncertainty

A single contact frame loses the uncertainty between samples. The review command
now propagates bracketing times into interval bounds, reports projected joint
ranges, rejects overlapping contacts and refuses a cut within a segment.
Nine tests pass. Synthetic contacts at frames [5,6] and [14,15] span 0.32–0.42 s
or an outward envelope of 76–101 ticks. A 90° projected elbow with 30/40 px
segments and 2 px radial errors spans 76.60°–103.40°. The missing knee stays
null. Next, verify timing precision against an independent decoder and check for
outward rounding drift at clock boundaries.

## 06 · Exact tick boundaries

Decimal timestamps 0.033333333 and 0.066666667 produced an incorrect [7,17]
tick envelope for 30 fps frame boundaries. Added exact per-row time bases
and rational PTS arithmetic. The same case now gives [8,16], with nonzero
stream start covered. All 11 tests pass including a comparison with FFprobe
of 30 timestamps and the time base. The H.264 stress file also agrees on
640 × 360, 750/31 fps, 1/12800 s time base and 1.24 s duration. Unknown
sample aspect is reported as null. Next, run the original source audit
when accessible and validate court appearance statistics.

## Court audit 01 · Stationary view retrieval

A hard-cut detector cannot identify which views share a camera. Sampling 48 paired
RGB probes per perimeter edge retrieved all 30 generated frames despite a background
change. Masking the lower edge still left three supported sides. Horizontal shifts
of −12, +12 and +26 px were rejected. Both court tests pass. Next, probe a false
match with the same edges but a different playing surface.

## Court audit 02 · Surface consistency

A color-swapped table scored 1.00 on every edge. Added four perspective-normalized
surface patches and an optional encoded RGB ratio check. It rejected the changed
surface with zero supported patches and gave four of four at 0.5×, 1× and 1.5×
unclipped gain. Three tests pass. An occluder leaving only two patches moves the
raw median from [40,75,120] to [140,157.5,180]. Next, withhold unreliable samples
and quantify spatial variability on accepted frames.

## Court audit 03 · Photometric validity

Excluded unsupported patches from the median and withheld all color on failed
matches. Added a display-code brightness proxy for four spatial zones. Five
tests pass. One obscured patch left [40,75,120] unchanged. Two obscured patches
yielded blanks. Four zones stepped by 5 values recovered a 15-level range.
The H.264 fixture shifted [40,75,120] to [37,73,116]. Even with unchanged court
color, frame 25 changed background abruptly. Next, isolate cuts before aggregating
appearance across time.

## Court audit 04 · Segment boundaries

The previous detector conflated two matching camera views around an edit. Join
the anchored scan against the frame audit, check exact indices and presentation
times, and split on unmatched frames and cut candidates. Seven tests pass.
The lossless fixture separated [0,24] and [25,29] into 0.98 and 0.16 s spans,
and the default cutoff removed the short span. A 40 ms clock mismatch failed.
Next, check for large unsampled time gaps inside apparently continuous views.

## Court audit 05 · Sampling continuity

Six frames with a 5 s gap previously passed as a 5.16 s continuous shot.
Split on large PTS jumps and expose maximum sample gaps. The regression case
now gives two 0.08 s spans and no matches over 0.5 s. In the H.264 fixture a
60 ms threshold split the known 80 ms interval at frame 15 separately from
the cut at 25. All 19 tests pass (eight court, eleven core). Next, apply
both passes to reviewed originals and verify false positives across scenes
when accessible. No inferred values from these synthetic examples are presets.

## Motion review 01 · Leading-edge bias

At 1 px displacement a synthetic 6 px diameter target's positive temporal
contrast shifted its centroid 2.2 px forward. Recovering the complete compact
bright component reduced peak error to zero across ten movements of 1, 2, 3,
5 and 7 px in both directions. All 20 tests pass. A 13-sample horizontal
exposure smear is still missed at 20 px displacement. Next, test a constrained
blur response with explicit lower-confidence labelling.

## Motion review 02 · Fast horizontal smear

Eleven of eleven moving smears of length 13 were absent from the original
scan. The optional contrast-weighted detector now recovers all 33 visible
centres across box widths 13, 17 and 21 at 22 px displacement with under
0.03 px error on a uniform background. A square patch remained blank and
two smears stayed ambiguous. Both motion tests pass. Next, challenge the
baseline with competing moving highlights and known speed changes.

## Observations 01 · Verify the two time bases

The coordinator supplied metadata for four original edits and caption values
for one counter-loop. Local source decode remains unavailable. Numeric validation
of the 132,860 reported frames found nominal duration residuals of 0, 0, 0.277
and 3.333 ms. Substituting marked capture rate for encoded rate correctly failed.
Recorded anonymous observations with unconfirmed sizes left null. Next, convert
the authored caption values to SI with explicit limits on interpretation.

## Observations 02 · Counter-loop magnitudes

The authored spin numbers are rpm while the engine uses rad/s. Added a scalar
conversion and retained unknown signs and axes. Two checks pass. The captions
imply 377.51 and 674.08 rad/s and a spin parameter falling from 1.452 to 0.778.
A newly assumed angle convention requires review. Next, evaluate the motion
relative to the engine step and quantify a swept-contact regression case.

## Observations 03 · Contact sampling

The coordinator confirmed 640 × 360 for the remaining two sources. Added a
sampling-scale and synthetic plane-crossing test. All three scenario checks
pass. At the annotated incoming and racket speed magnitudes an aligned closing
case travels 80.83 mm per tick, skipping the entire contact band at endpoints.
The analytic first touch 1.0524055 ms yields a 20 mm separation when integrated
independently. Next, propagate coordinator-reviewed stroke windows to gameplay
and animation timing without confusing replay time with live cadence.

## Observations 04 · Reviewed exchange windows

Three coordinator-reviewed intervals cover 80 + 60 + 30 frames. The scenario
audit checks inclusive counts and refuses replay timing. Four tests pass. The
live sample gives three alternating phase envelopes of 0.60–0.76, 0.32–0.52
and 0.36–0.60 s. We widened the first approximate mark by ±1 frame. Distinct
retreat, close-table and replay movement notes are in the calibration guide.
Next, solve a feasible broadcast camera against uncertain screen bounds.

## Observations 05 · Framing ambiguity

The reported broadside bounds leave focal length undetermined. Added an
analytic camera construction and checked its landmarks with Three.js. Five
scenario tests pass. Vertical fields of 15°, 22° and 30° each reproduce the
assumed width 0.315 and vertical range 0.53–0.67. A synthetic 1.6 m reference
segment spans 26.84–27.99% height. These are projection checks only. Next,
validate against moving game geometry when available and obtain reviewed ball
locations before assigning any image-space sample to an actual rally.

## Motion review 03 · Multiple moving highlights

Four of nine eligible positions went blank when a second object moved into
the frame. Optional short-flight continuity recovered the four unique
candidates in the predicted neighborhood. Three motion tests pass, including
an unresolved tie and a doubled inter-frame time. Next, test what happens
when only the distractor remains and the actual ball is hidden.

## Motion review 04 · Distractor during occlusion

The synthetic ball was hidden at expected x = 90, but the tracker output a
lone unrelated highlight at x = 260. Added an explicit discontinuity state
and guarded against a long clock gap. Four motion tests pass. The outlier
and a separate 320 ms gap stayed blank. The next real detection at x = 110
was available for review. Next, challenge the detector at the observed
broadcast scale of roughly three pixels per ball.

## Motion review 05 · Broadcast resolution

The reviewed width near 201.6 px implies a diameter around 2.94 px at the
same depth. In the synthetic five-position small-object sweep a 6 px filter
retained just one target. Deriving scale from the long edge yielded four
centres, tagged three one-row footprints and left the longest smear blank.
Five motion tests pass. The scale needs validation on real ball-frame
annotations and cannot resolve rotation or unobserved locations.

## Exchange comparison 01 · Native match sampling

Single-shot synthetic cases could not establish the distribution of simulated
stroke spacing. Added a read-only trace at the engine tick interface and ran
24 full matches using separately staged module snapshots. An elite seed-1
recheck reproduced all 347 contacts byte-for-byte. A malformed skill argument
failed. Next, remove cross-point and service intervals before comparing timings.

## Exchange comparison 02 · Eligible gaps

Raw event deltas include service flights and intervals between points. Added
file, toss and side boundaries with two passing tests. The 24-match sample
contains 5,252 paddle events and 2,252 eligible gaps. The 5th, 50th and
95th percentiles are 87, 111 and 121 ticks. Next, check whether whole
four-stroke sequences align to one common origin within the observed bounds.

## Exchange comparison 03 · One clock across all contacts

Three separately plausible gaps can imply incompatible offsets for shared
contacts. Added a common-offset intersection check. Three tests pass. Gaps
145, 77 and 87 ticks require 96.25 ms of phase expansion despite fitting
individually. None of 274 overlapping simulated windows fit as recorded. The
best needed 56.25 ms per end. Next, examine lateral and depth excursions.

## Exchange comparison 04 · Movement between impacts

Contact positions alone can miss recovery steps. The native probe now samples
both roots at every tick. Four comparison tests pass, including a constant
endpoint case with significant motion in between. Across 274 windows, median
lateral excursions were 0.421 and 0.400 m. Depth excursions were just 0.037
and 0.029 m. The reviewed shot shows a retreat without a measured distance.
Next, check rarity across independent matches and avoid counting overlapping
windows as independent evidence.

## Exchange comparison 05 · Match weighting and browser check

Added match identity checks, a duplicate trace rejection and one-best-window
statistics per match. All five comparison tests pass. The 24 independent
seed/skill combinations each contributed at least one window, and median
best expansion was 63.54 ms. The browser fixture measured 47 live frames
with actual skinned meshes. Full silhouettes were larger than the root-based
estimate by several percentage points. See the comparison report for the
sample selection and revisions. Next, repeat against merged modules and
validate the effect of purposeful depth changes on recovery cadence.

## Screen comparison 01 · Read the actual browser image

The requested integrated base cf14115 passes browser entry checks but uses the
static calibration fallback. In a separate checkout, added pending departmental
snapshots to that base and built the browser entry with Emscripten 4.0.10.
The first screen detector found 30.83% blue fill in the staged 960 × 540 view,
rejected portrait and found no candidate in the fallback. Its generated CLI
test passed. The inner paint underestimates the projected 31.50% outer edge.
Next, recover the outer white boundary and exclude attached blue supports.

## Screen comparison 02 · White border and supports

A 960 px screen width gave about 296 px of blue fill instead of 302.4 px
of projected tabletop. Recovered boundary pixels and discarded support bars
by requiring continuous row support. Two generated tests pass. Real staged
captures measured 31.55% at ready, 31.57% during a short retreat and 22.39%
after a sustained retreat. All three near-edge widths are within 1 px of
the camera calculation. Next, reject lookalike rectangular graphics.

## Screen comparison 03 · Perspective and false positives

A plain blue rectangle with no perspective was accepted as a court. Added
bilateral taper checks and a separate far-edge width. Three tests pass,
including flat and inverted negatives and four resolutions. In staged
captures, near/far widths were 31.55/28.55% at ready and 22.39/20.26%
after retreat. Next, measure served poses directly at the game entry route.

## Screen comparison 04 · Production route

A saved still did not establish whether play input widened the camera.
Added a private Chromium capture driver. On a staged release, six screenshots
showed near widths of 31.57, 31.57, 26.24, 23.18, 22.29 and 22.29 percent.
I inspected the serve, retreat and point views. Both players remained visible.
A destination inside the checkout was rejected. At three samples the last
presentation lagged the engine by 14–15 ticks. Next, calculate movement on
the presented timeline and reject stale or unmeasurable sequences.

## Screen comparison 05 · Presented timing

The steepest interval spanned 72 simulation ticks but only 58 presented
ticks. Using presentation times changed its magnitude from 10.19 to 12.65
percentage points per second. Added sequence analysis with stale time,
path and missing-court checks. The staged release widened by 9.27 points,
with horizontal centre error below 0.1 px. The fallback returned missing.
The suite passed 39 offline tests and 154 frontend tests with one skipped.
The build passed with a chunk size warning. Next, inspect a controlled
multi-contact rally for recovery and paddle timing relative to contact.

## Exchange 01 · Reach post-service play in the browser

The retreat test ended after reception. Used a controlled keyboard clock
and two J taps through the app to reach six paddle contacts at ticks 124,
335, 438, 541, 632 and 741. The repeated instrumented run produced the same
contacts. The test uses the staged snapshot in screen.md. The engine kept
full control of player motion and outcomes. Next, check which animation
updates were actually presented near each contact.

## Exchange 02 · Confirm submitted frames

The hook observed 193 updates but only 96 distinct canvas presentations
were confirmed on one run. Added a clock join with strict ordering and
two passing tests. The sixth physical hit first appeared seven ticks later
in follow-through. Two four-hit windows needed 121.25 and 108.75 ms
of phase expansion. Next, check for follow-through before contact and
a subsequent phase reversal.

## Exchange 03 · Isolate early follow-through

Added a phase-order diagnostic and a skipped-frame regression. Three tests
pass. Observed follow-through at 436, contact at 438 and a new contact cue
at 441 on two staged revisions. Both cues were submitted in the first run
and only the early follow-through was confirmed in the second. The latest
staged point ended at 676 after four paddle hits. Next, directly measure
hand, blade and body kinematics across the stage correction.

## Exchange 04 · Measure blade, grip, hip and feet

Stage labels could not establish a wrist discontinuity. Added a direct
world-space observer and measured four hit windows on the newer staging.
Grip error stayed under 0.01 mm. From ticks 436 to 441 the blade moved
46.4 mm and the hand 45.4 mm, with no sampled reversal in blade Z.
Four tests pass, including unequal time intervals. Next, test adjacent
physical contacts by the same side and avoid counting them as a rally.

## Exchange 05 · Distinguish contact pairs from distinct strokes

The alternative U then J route produced adjacent side-0 paddle events
at 642 and 643. Verified matching event sequences on two browser runs.
Kept both markers, excluded incident gaps and flagged both as uncertain.
The CLI kept two gaps of 104 and 111 ticks. Five focused tests pass. An
independent set of 24 newer native matches contained three same-side
pairs. Next, check how the exclusions affect whole-match comparisons.

## Exchange 06 · Native and browser parity for ambiguous strokes

The native comparator initially counted a window ending at the first of
two same-side taps. Shared the pair rule with the browser analyzer. Across
24 matches at each snapshot, the older 5,252-contact study was unchanged.
The newer 6,565-contact set lost three gaps and one window, retaining
2,919 gaps and 391 windows. Median spacing stayed at 107 ticks. Next,
check recovery time and foot travel on wider defensive trajectories.

## Movement 01 · Equal weight per match

Window pooling favoured longer exchanges. Added per-match median and
maximum root ranges using the more mobile player on each axis. Seven
focused tests pass. The median of lateral medians fell from 0.608 m to
0.183 m across 24 matches per snapshot. Median lateral maxima fell from
1.009 m to 0.564 m. Next, isolate the contributions of the four changed
native components without altering their source.

## Movement 02 · Matched component comparisons

The baseline comparison changed four components at once. Added matched
seed and skill comparisons, with eight passing focused tests. Built all 16
component combinations. The 384 matches reproduced both endpoint datasets.
Opponent replacement reduced median X range in 24 of 24 earlier-engine
pairs and 23 of 24 later-engine pairs. Next, identify where the shift
arose and whether longer rallies explain the smaller medians.

## Movement 03 · Limit overlap from long rallies

Added an opening-only comparison to control for repeated windows per
rally. Nine focused tests pass. Switching the opponent from 84634f1 to
03ae929 reduced typical X on openings across all 24 matched cases. The
median paired reduction was 0.405 m, while eligible openings rose from
97 to 183. Next, exercise wide movement directly with a keyboard
retreat and measure the foot and hip response.

## Movement 04 · Exercise a diagonal retreat at the app entry

Added a controlled S and D retreat after Space, a foot observer and
planted-interval checks. Six focused movement and pose tests pass. The
keyboard root spanned 1.158 m laterally and 1.947 m in depth. The camera
widened from 31.50% to 27.03% table coverage. Each ankle stayed within
0.01 mm between samples marked planted. Both feet had active swing flags
in 11 of 90 samples. Next, inspect actual clearance and foot order.

## Movement 05 · Validate ankle clearance independently

Added a rest-relative clearance and signed stance calculation. Seven
focused pose tests pass. Of 90 updates, six had both ankles raised by
more than 5 mm. Stance ranged from 0.406 to 0.826 m without a crossover.
During visual review a dark triangle hid the far player's shoes at
ticks 364 and 393. The production route reproduced it. Next, isolate
the arena geometry and automate detection on real captures.

## Movement 06 · Isolate the retreat occlusion

The table stayed in frame even when a triangle obscured the receiver.
Added a repeatable release capture route and a two-part occlusion check.
It flagged all three affected ticks among ten samples and neither of two
clean controls. At tick 384 temporarily shortening only the X span of the
arena underfloor cleared the image. Resetting it reproduced the original
defect byte for byte. No runtime code was changed. Next, rerun with the
current integrated renderer and exact engine and opponent candidates.

## Service study 01 · Establish the current candidate

On 0b0176b with engine a7753ba and opponent 32eb579 the camera angle
caused the framing detector to reject all ten diagonal captures. Revised
the taper check and added an off-axis negative control. Seven screen
tests pass. Table width measured 31.52–27.02% and the earlier triangle
was absent. Entry and parity passed. The first J return landed on the
hitter's side at 505 after a physical hit at 442. Next, separate service
quality, opponent contact and legal return placement.

## Service study 02 · Separate reception from placement

A point result alone did not explain whether the receiver reached the
ball. Added 360 WASM serve trials and two tests of the input grid and
outcome classifier. All 360 reached the receiving paddle, 188 landed,
120 hit the receiver's half, 50 reached the floor first and two touched a
blade before landing. Of 72 short trials only seven landed. Next, inspect
signed spin at blade exit, both table bounces and reception.

## Service study 03 · Inspect signed spin

Added pre/post tick velocity and rotation brackets to single-event frames.
Three tests pass, including mirrored and diagonal trajectories. For spin
intent −1, 0 and +1 the modeled median topspin at service exit was +51.55,
+80.34 and +109.13 rad/s. All 360 remained positive through reception.
The private source supplies no calibrated axis. Next, measure return launch
angles and contact height against the net and table limits.

## Service study 04 · Separate low-contact failure modes

Added a reproducible summary and a test for ambiguous brackets. Four
service tests pass. The 20 short low contacts all returned onto the
receiver's half at median +3.37° elevation. The four deep low contacts
all missed the table at median +14.52°. Next, independently replay
the outgoing packets through the native flight solver to test the
clearance and depth limits.

## Service study 05 · Replay receiving-blade exits

Exported the completed WASM tick after reception into a native launch
fixture. The native ball solver reproduced the exact surface and event
tick on 359 of 359 eligible trials. One intervening blade contact was
excluded. Corrupted tick, surface, truncated row and empty inputs failed.
Next, test small elevation changes at fixed speed and spin to separate
clearance failures from overshoot without editing the game.

## Service study 06 · Test opposing launch adjustments

Swept the native trajectories at unchanged exit speed and spin. All 20
short low contacts required a positive launch change for a clean landing
with 50 mm margin, median +7.75°. The four deep low contacts required a
negative change, median −6.75°. Added two model-derived launch fixtures.
Five Node/C++ tests pass, including timing rejection. Next, test actual
paddle input and contact dynamics against these two distinct failure modes.

## Service study 07 · Correct the contact landmark

The event stores the rubber point, initially mislabeled as the ball
centre. Added a native swept-contact observer and corrected the label.
All 360 points and completed packets matched. The centre-height alternative
adds one short case, trial 354, to the 24 point-height cases. Both median
launch changes stand. Next, examine blade orientation and surface velocity
in the two low-contact groups.

## Service study 08 · Measure the receiving surface

The angle sweep held the ball spin fixed and did not describe the paddle.
Measured the actual contact normal and local blade motion during native
replay. All 360 hits were full-face contacts. Trial 112 had a +2.03°
normal and 0.33 m/s upward blade speed. Trial 312 had −4.97° and 1.84 m/s.
A deliberately shifted tick failed validation. Next, verify an actual
low serve through browser input and check the reference timing bounds.

## Service study 09 · Browser input confirmation

Added real keyboard short and deep routes and a release packet verifier
with timing, actor and position negative controls. The short route hit
the receiving side again at 407. The deep route reached the floor at 575.
All seven events per route matched the replay at each actual release tick,
with zero position delta. Six service tests and 52 Python tests pass.
Next, compare later engine changes against these command and placement
diagnostics before recommending a specific contact adjustment.

## Response test 01 · Preserve the decision boundary

Launch sweeps skipped command and movement physics. Added a single-tick
adapter path and compared against complete native and WASM runs. All 360
controls matched through first event. A 1-tick error was rejected. Five
swings began before the last service bounce, including trial 312. The
delayed observer lacked the completed bounce in 184 cases. Next, vary
one command component at a time without changing commitment time.

## Response test 02 · Isolate power and spin

Added one-axis command changes with speed, elevation and signed rotation
after the hit. All 11,520 altered native shots reached the receiver.
At least one power or spin value gave a buffered landing in 302 control
or varied trials combined, but none of the 25 low-centre trials. Trial
312 still had negative top at every spin setting. Next, measure whether
varying both controls together removes these limitations.

## Response test 03 · Check for interactions

The single-axis scans could miss jointly necessary changes. Tested 83,160
power/spin combinations. Buffered coverage rose to 323 of 360, including
all four deep low trials at power zero and spin −1, −0.9 or −0.8. All
4,851 low short shots met net or own side first. Next, isolate earlier
timing on those same shots with unchanged original power and spin.

## Response test 04 · Separate commitment and contact time

Replayed each swing 1–12 ticks earlier with a single trigger and the
same movement instructions. No early variant alone landed cleanly in
the low group. The earliest shot moved trial 112's bounce 0.354 m closer
to the net, while trial 312 overshot farther. Next, combine an earlier
swing with different commands and test how many low short cases remain.

## Response test 05 · Test jointly earlier, stronger and softer strokes

Added two earlier decision times to the 231-command grid. Of 11,550
replays across 25 low trials, 50 ms advance yielded at least one buffered
landing in four short trials and none of the deep trials. A 25 ms advance
helped one short and three deep. Trial 112 remained unsolved. Next, use
recorded paddle paths to measure face-angle sensitivity independently.

## Response test 06 · Isolate the blade normal

The previous experiments left the pose generator in control of pitch.
Replayed 1,525 orientations on the recorded centre paths. All 25 zero
offsets matched the native first event and position. The closest tested
offsets had median +7° short and −5.5° deep. Every case admitted a
buffered landing at some tested tilt. Next, exercise replay checks at
the actual browser release ticks and automate negative controls.

## Response test 07 · Verify actual browser release times

The grid used tick 29 even for a long hold. Added release ticks to the
native reader and a browser-to-WASM-to-native test. Two new Chromium
runs gave seven events each with zero position error. All five altered
inputs per route were rejected. The 116-tick deep release confirmed
the same −6° sample as the fixed-clock grid. Next, retest the two user
routes when the candidate engine or opponent changes.

## Response test 08 · Preserve a simultaneous service bounce

On a079f7d with engine d3eb84f the probe rejected trial 198 when the
decision and service bounce shared tick 279. Accepted one far-side
table event and kept all other guards. All 360 controls passed for
main, that engine alone and the engine plus opponent 5e761b6. On main
all 1,525 orientation variants and both browser routes also reproduced.
Next, diagnose an ambiguous altered contact in candidate trial 98.

## Response test 09 · Account for missed receptions

The new engine's short serve permits two receiver-side bounces. The
command probe previously stopped at trial 98 when a modified shot
missed. Added a distinct double-bounce outcome with empty kinematics.
Both 5,544-command short-tap sweeps completed. The combined candidate
had 376 such misses. The integrated baseline and browser regressions
were unchanged. Next, test command resolution near the best short push.

## Response test 10 · Resolve the narrow push region

Added a 0.025-step command scan and checks for samples outside the
specified range. Across 6,936 short-tap candidates the best shared
setting rose from 14 to 15 buffered placements. No cut-input trial
succeeded. Both candidate keyboard routes reproduced exactly (seven
and eight events). Current main control placements and the two browser
replays also passed. Next, test which delayed visual cues distinguish
the short falling delivery without reading the server's input.

## Analog test 01 · Cover intermediate controls

The digital grid omitted intermediate spin, diagonal aim and short
holds. Passed 300 new inputs through the actual pad reader and WASM
on four separate seeds. Main a079f7d landed 61/1,200 and the staged
616ac6f plus 5e761b6 landed 1,185/1,200. A second candidate run matched
byte for byte. Next, check how charge time changes actual submission
and whether the failures persist at realistic release ticks.

## Analog test 02 · Verify controller timing

Added clock-aware submission and a real app route with synthetic browser
controller readings. The diagonal serve released at 34. All eight
candidate events agreed with WASM. Across 1,200 retimed cases, no
outcomes or relative event ticks changed. Coordinates differed by up
to 1.07 micrometres. Two mapper tests pass. Next, isolate rotational
sign changes before and after table friction at partial pressure.

## Analog test 03 · Trace reversal at the bounce

Paired spin samples across contact, distinguishing zero and missing
brackets. All 240 full cuts on 616ac6f plus 5e761b6 reversed to positive
top on the first bounce. None of the partial −0.55 inputs started
negative. All 1,200 receiver exits were negative. Three tests passed.
Next, find the smallest sampled pressure for negative service spin.

## Analog test 04 · Bound the sign transition

The −0.55 and −1 samples left a wide pressure interval. Added 51 steps
per angle, radius and hold, detecting multiple, absent and incomplete
crossings. All 60 candidate series transitioned once, with first sampled
negative pressure 0.72 to 0.76. Four tests pass. Next, check whether
the strongest candidate results hide failures on new seeds and less
regular controller samples.

## Analog test 05 · Check generalization on different seeds

The first grid had few holds and just four seeds. Added 1,024 matched
pairs on 16 different seeds and 64 low-discrepancy input combinations.
Candidate 616ac6f plus 5e761b6 landed 984 interior and 970 full-stick
returns. Full-stick failures ranged from 11 to 50 ms hold. Five tests
passed. Next, validate the distinction between wrong-side bounces,
overshoots and lateral misses on the paired sample.

## Analog test 06 · Separate floor and net contacts

Observed the exact WASM packets on either side of a descending crossing
of ball-centre height 0.78 m. All 2,048 traces were unchanged when the
observer was enabled. Of 38 clean floor misses, 32 were already beyond
the end line and six crossed within the tick. Twelve analog and service
tests pass. Next, resolve the six ambiguous lines with native substeps.

## Analog test 07 · Resolve the edge of the table

Added a native substep replay with two-endpoint agreement checks. All
38 unobstructed floor misses were long by 3.55–161.09 mm at table
height. Straight interpolation differed by at most 0.065 mm. Altered
ticks, altered endpoint coordinates and trailing fields were rejected.
Twelve Node/C++ tests passed. Next, compare later candidate timing and
detection of short falling deliveries against this validation sample.

## Alignment test 01 · Retain the common timing offset

Earlier aggregate counts could not identify which rally to inspect.
Added a per-fit record with a fractional source origin interval, player
order and root ranges. Ten comparison tests pass. None of 290 main
windows fit, eight of 281 candidate windows did. Only two began on
side 0. Next, verify each selected rally through browser WASM.

## Alignment test 02 · Check the native sample against WASM

Re-ran the pilot through the release AI and gameplay bridges. All eight
windows matched their exact paddle ticks, players and serve boundaries.
Largest root-range error was below 4.87 micrometres. Wrong serve, actor
and 1 mm root drift were rejected. Next, inspect the actual presented
character geometry in the earliest left-first exchange.

## Alignment test 03 · Inspect the presented court

Standalone state did not establish the composition. Added an app-level
pilot replay and projected both skinned meshes after presentation.
Chromium showed both full bodies and the centered table in six wide
captures, then the point close-up. Ten events matched with zero position
error. Table width was 31.50%, but median body extents exceeded 30%.
Eight of 51 draw intervals exceeded ten ticks. Next, account for skipped
draws when comparing visible poses with apparent stroke windows.

## Alignment test 04 · Bracket each draw

Nearest nominal reference frames sometimes showed a future or earlier
game tick. Changed the capture schedule to the first actual submitted
frame at or after each contact, retaining the previous tick. Four
coverage tests passed. The four Chromium captures were left, right,
left, right with waits of 1, 3, 4 and 6 ticks. Next, test hip and foot
motion to distinguish a step in from the observed retreat.

## Alignment test 05 · Measure the actual stance

Unsigned movement ranges hid the direction of travel. Added world
joint sampling after the draw and side-correct depth, stance, lean and
knee analysis. Seven tests passed. Across 71 Chromium poses, right hip
depth decreased by .265 m, maximum retreat .026 m. This timing match
fails the qualitative retreat comparison. Next, check both left-first
cases at the apparent relaxation phase and isolate extra contacts.

## Alignment test 06 · Check alternate endings

The four-hit fit could conceal a fifth paddle event or delayed score.
Added event bounds over every feasible source origin and stopped at the
first point. Nine coverage and movement tests passed. Six of eight
scores came before the relaxation landmark. Of the two left-first
sequences, one had an extra paddle event and the other scored around
frame 73.5. In Chromium, the latter matched all eleven events with
zero position error and both players remained ready at frame 60.
Next, rerun the probes after engine integration and check if apparent
recovery matches native movement between events.

## Alignment test 07 · Preserve native same-tick events

The integrated sampler failed on two paddle events sharing tick 13537.
Added checks for speed, side, root identity and resets of all movement
ranges, retaining the raw events but excluding the ambiguous pairs
from timing. Eleven comparison tests and Ruff passed. All 24 matches
at 7e3f7e7 now parse with four same-tick pairs. Next, verify integrated
WASM and presentation for the selected matches.

## Rally diagnosis 01 · Separate gameplay and pilot

Changing both controllers together could not distinguish which side
shortened rallies. Loaded the AI pilot and gameplay from independent
release WASM instances. Used the QA assembly tool on 956c56e with the
opponent delta from 5e761b6. Across 24 matches per assignment, six
paddle events were reached on 766/1,723 main points, 172/1,808 with
the new built-in opponent alone, 148/1,406 with the new near pilot
alone and 23/1,872 with both. The equal-build runs reproduced all
9,087 and 6,831 native hit ticks and actors respectively. Next, remove
repeated blades and distinguish net from long and short return errors.

## Rally diagnosis 02 · Localize shorter rallies

Raw six-hit totals included repeated impulses. Excluded complete
ambiguous points and classified the flight after each paddle event.
On main, 1,010/1,132 fourth events led to a fifth. With both controllers
changed, 250/943 did. Of the 693 stops there, 354 included a net event
without a receiving-side bounce and 203 ended on the floor without a
net or table event. Three negative and classification tests passed.
Next, separate physical events from actual bounce-qualified returns.

## Rally diagnosis 03 · Require the intervening bounce

Alternation alone counted touches before the first bounce and one late
blade simultaneous with a second bounce at tick 12056. Validate both
service bounces then a single receiving-side bounce before each later
stroke. All 96 matches parse and five tests pass. Fourth-to-fifth
continuation was 1,007/1,127 on main and 201/871 with both controllers
changed. Six-count totals fall to 745 and 19 respectively. Next,
compare the individual opponent revisions against this same engine.

## Rally diagnosis 04 · Verify event-level parity and command range

Hit ticks alone did not establish surface outcomes. Added native
series export and compared all 20,888 main and 16,308 candidate
physical events with the WASM runs. Every position, speed, decision,
actor and tick matched. Added the 4,320-command service grid to separate
independent axis limits from the stick sample. Two tests passed and
both builds' grids reproduced byte for byte. Main had 40 long returns
at X=+.88, Z=+.88. An intermediate revision stopped with an incomplete
match near a net event. Next, locate the failure and avoid survivorship
bias when comparing controller revisions.

## Rally diagnosis 05 · Compare only common complete matches

Some historical revisions failed before the last game. Added single
seed replay, last-state diagnostics and explicit intersection of
completed matches. Six tests passed. In the 22 common seed/skill pairs
across six versions, changing only the low counter policy from 27dc945
to 1920eb8 increased fourth-shot net failures from 80/416 to 296/571.
A separate expanded run of 5e761b6 rejected the tick after 47612 on
seed 19, level 0. Next, reproduce this in WASM and localize the failing
stage without changing the game code.

## Rally diagnosis 06 · Observe rejected contacts

The isolated ball advanced with zero collisions. Added a diagnostic
GNU linker observer to inspect the unmodified integrated contact path.
At 47613 the blade and end edge alternated eight times, exhausting
the 16-event budget. Repeated diagnostics matched byte for byte. A
control match at level 1 seed 4 was identical with and without observers.
WASM repeated tick 47612. Next, minimize this into a direct test
independent of the controller selected by future builds.

## Rally diagnosis 07 · Keep the squeeze reproducible

A revised controller can avoid the failing approach. Reduced it to
one isolated production contact call with a static far paddle, then
rotated the court and perturbed blade height. Both native and WASM
rejected 20/82 steps over a contiguous .9 mm span, including both
zero-shift cases. The optional strict gate correctly returned 1 on
956c56e. Next, compare the newer controller with matched serve grids,
late exchange survival and the scripted browser entry.

## Rally diagnosis 08 · Verify the service commands

An independent-axis fixture alone could not establish keyboard
reachability. Reconstructed all 135 inputs through the actual controls
module, including simultaneous arrows. No command differed beyond
1e−12. On 956c56e the newer 3ec2936 pilot landed 4,319/4,320 grid
returns, including 288/288 at lowest charge and short depth. Three
Chromium keyboard returns landed. All eight QA matches completed.
Next, verify the long-return distances against unbroken native flight
and quantify signed spin on the new joint build.

## Rally diagnosis 09 · Check uninterrupted long-return flight

A linear height crossing alone did not verify contact order. Added
first-surface export from the command grid with bracket checks.
All 111 clean floor cases over four builds reproduced in the native
flight model. Maximum Z refinement was under .067 mm. Main short +X
median overshoot was 460.5 mm. The revised opponent's remaining miss
was 6.26 mm long on both engines. Four Node tests passed. Next,
compare larger scripted QA samples by control pattern.

## Rally diagnosis 10 · Isolate control-pattern changes

CPU matches did not predict scripted gamepad results. Extended the
WASM observer to replay the QA driver and verify every game score,
then split the sample by pattern and server. Seven analysis tests pass.
Each 128-seed sweep finished. For 3ec2936 alone versus the 9ee00e6
combination the push pattern fell from 25/32 matches to zero. Own-serve
points reaching a fourth hit fell from 484/1,303 to 183/967. Next,
verify the exact published branch and isolate that third-shot change.

## Scoring pressure 01 · Test completed packets at game point

A complete contact step did not establish enough capacity for the
decision. Shared the measured interval between the original probe and
a new match adapter test. Constructed three controlled contexts per
accepted step using the public match actions. On 956c56e, 62/82
steps completed. Of 186 score checks, four were rejected. The
−700 µm offset produced 15 raw events on both ends, leaving room
only for a single point. Next, determine when the decisive event
occurs and which later contacts belong to an already dead ball.

## Scoring pressure 02 · Locate the decisive contact

A full packet hid the first decisive contact. Fed each accepted
sequence through a copy of the public rules adapter one event at a
time, stopping at the decision. In all 186 scenarios the second event
decided the point. The shorter diagnostic packet occupied at most
five slots, with identical winners, scores, phases and award kinds for
all 182 successful full-packet calls. This does not complete rejected
physics. Next, test the actual pre-impact rules state on seed 19.

## Scoring pressure 03 · Test the failed rally's own rules

Prepared match-point contexts did not establish what the rules
could see at the original failure. Captured the rejected tick using
the native observer, then evaluated a copy of the rules only.
The last accepted event was a side-0 bounce at tick 47612. Player
0 was next at 4–4 in game three. The second provisional event would
give player 1 the point, but nothing was committed. The successful
seed 4 control match remained identical. Next, count actual packet
occupancy in completed native and QA runs.

## Scoring pressure 04 · Measure full-match packet occupancy

Single-tick edge fixtures cannot estimate frequency. Added a best-of-five
score reconstruction including serves, lets, deuce and all decision
slots. Three tests passed. Across 512 completed QA matches and 144
completed pilot matches from the earlier sweeps the inferred maximum
was nine occupied slots, six physical. These successful runs cannot
exclude failed contact loops. Next, compare inferred counts to packets
read directly at the release WASM boundary.

## Scoring pressure 05 · Prevent partial success from masking rejections

The score rows contained only accepted physics. Added explicit totals,
an assertion-enabled build requirement and optional strict verification
covering both failure modes. The native and WASM CSVs matched all
186 contexts. Both reported 20/82 physics rejections, four overflows
and peak prefix five. The strict exit was 1. The refactored original
edge CSV remained byte-identical. Next, compare event accounting
against actual release packets for the scripted patterns.

## Scoring pressure 06 · Compare recorded and reconstructed packets

Earlier occupancy totals were inferred. Added an optional WASM
packet recorder with per-tick category checks. The four 128-match
QA sweeps agreed at all 311,201 populated packets. A deliberately
removed award was rejected. All four pressure tests passed, and
the normal no-recorder path reproduced 24 native matches and 20,888
physical events exactly. Next, rerun the edge and scoring fixtures
on the next integrated build, with both normal and strict results.
