# 04 · Player biomechanics

## Integration

Include `biomech/locomotion.hpp`. Store one `tt::biomech::Motion` per player with
the engine's rollback state. Initialize with `{}` on reset and place the
player root on the correct side. At each 240 Hz tick, after resolving intent
and before solving the paddle, call

```cpp
tt::biomech::step(motion[side], snapshot.players[side], side, input, opponentHit);
```

Use world X/Z, near side 0. Supply an opponent impact pulse for the split
step. For a root target replace input with
`tt::biomech::track(motion, player, side, target, input)` every tick. Query
`tt::biomech::reach(motion, player, side, requested)` for a paddle centre
limit, separately from collision detection. The envelope is an approximation
including arm, torso and blade. It provides no guarantee of a legal contact.
Only the world root in PlayerState changes. Keep gait, velocity, load, balance
and compression available for pose consumers. Snapshot v1 has no pose fields.

## Validation

Run `WASM=1 native/biomech/tests/run.sh` from the repository root with
Emscripten 4.0.10, Node and a C++17 compiler. Omit WASM for native only.
Distances, limits and timings below are simulation results or tuning choices.
Source footage could not be decoded, so these are uncalibrated against players.

### 1 · Root and reach

Baseline 103eb86 has a position but no locomotion. Added an acceleration-limited
controller with an asymmetric speed envelope, balance and load response, split,
shuffle, crossover and brake states, and a reach query. GCC 14.2 and Emscripten
agree on a 1 m lateral sprint in 107 ticks (446 ms), followed by a stop in 73
ticks (304 ms) at 1.638188 m from the start. The mirrored targets settle within
1 µm. Split cue lasts 36 ticks. CMake native smoke and npm run release pass.
Chromium opened the built page, returned 240 Hz from the production bridge,
and ran the same fixture separately via WebAssembly. The seed page displays a
version string and the bridge exports only the clock, so gameplay integration
still requires engine orchestration. Next, stress simultaneous braking and
steering near court limits.

### 2 · Steering at court limits

In 240,000 deterministic ticks with alternating two-axis intent, 3c35b68
exceeded 14 m/s² on 1,800 ticks and peaked at 16.444693 m/s². Project the
desired velocity into the stopping envelope, reserve the braking component
and solve for remaining steering authority inside the acceleration circle.
GCC, Node WASM and Chromium WASM all recorded a 14.000000 m/s² peak and
no violations. The 107/73 tick sprint and stop are unchanged. Native and
release builds pass. Next, reduce target overshoot after a change in direction
and measure settling time.

### 3 · Target tracking and direction changes

At 9ba2b8a, driving from (0, 2) to (.35, 3.7) deviated 128 mm from the
direct path and required 225 ticks to settle. Turning onto that target after
40 lateral ticks overshot X by 69.73 mm. Steering now uses a common stopping
speed along the displacement and damps velocity perpendicular to that ray.
Pass Motion to track for this feedback. GCC, Node WASM and Chromium WASM
reported less than 1 µm deviation from rest, 4.530 mm turn overshoot and
212/213 ticks to settle (within 5 mm and 0.05 m/s). Native smoke and release
builds pass. Next, test split-step ground reaction and loading.

### 4 · Split-step ground force

At e5f0adb reversing on tick 11 changed lateral speed from 0.167752 m/s
to −0.268633 m/s during the intended hop. Split now has 10 ticks pre-load,
16 ticks ballistic flight and 10 ticks landing. Steer and brake on contact.
Suppress take-off if the landing lacks braking space. A swing during flight
cannot restore traction. GCC, Node WASM and Chromium WASM measured zero
horizontal velocity change on all 16 flight ticks, 5.450 mm apex and zero
flight ticks from X = 2.99 m driving outward. Release and native smoke pass.
Next, add measured stride and support timing to distinguish shuffle and
crossover beyond their speed labels.

### 5 · Cadence and foot loading

At 4038959 a 45% lateral input left right-foot load at 0.499–0.500 in
ticks 121–170 from X = −1. Alternate primary support on a speed-dependent
cadence, blend its load pulse with push and brake forces, and preserve step
phase on gait changes. Same test now spans 0.207–0.664 with two support
changes over 170 ticks. Full input spans 0.161–0.805 with three. Native,
Node WASM and Chromium WASM agree, including mirrored far-side loads.

A separate scratch build used architecture ac62bfc, core c7a117e, controls
9465ad3 and AI 3bd7d2a. The core adapter stores Motion in Components and
calls step for both players. Its release replay matched all 1,201 packets.
In Chromium at 640 × 360, an observation wrapper recorded the real WASM
packet after each call from the app. Holding D moved X from 0 to 1.244438 m
in 120 ticks. After key release X settled at 1.935688 m in that run.
This is a local compatibility test with unmerged dependencies. The shared
wire packet exposes root positions only for movement. Next, check reach
projection against table clearance and out-of-range inputs.

### 6 · Reach limits at the table

At 1d54c76 a grid of 6,384 targets from Z = 1.61 returned 1,027 projected
paddle centres inside the space below the tabletop, and 696 projections
failed a second reach check due to roundoff. Clip the ray at the first
obstructed segment, report obstruction separately from effort and include
a boundary tolerance. The same grid and its far-side mirror now have zero
interior or rejected projections, with 1,041 clipped rays per side. Blade
shape is outside this centre-only test. Native, Node WASM, Chromium WASM,
the combined release replay and the keyboard drive/stop check passed.
Next, quantify gait chatter with noisy analog input.

### 7 · Analog stability

At b5911dd, alternating ±0.004 on steady 0.45, 0.70 and 0.90 commands
switched gait on all 85 sampled ticks, with an 8.064 m/s² acceleration
peak. Smooth small desired-velocity fluctuations above walking threshold.
Bypass the filter on release and large changes. The same input now causes
zero changes, peaks at 0.602 m/s² and brakes at 14 m/s² on the release tick
for all three speeds. Turn overshoot fell to 2.497 mm. The original sprint,
native/WASM suites, combined replay and Chromium keyboard test pass. Next,
validate prediction of the reachable time window during a moving approach.

### 8 · First reachable interval

Current reach alone misclassifies a wide target that becomes reachable on
tick 108 and a close one that leaves reach after 99 ticks. Call
`forecast(motion, player, side, stance, centres, count)` with candidate
paddle centres at successive 240 Hz ticks including now. It rolls a copy of
the current state toward a fixed stance. It returns the first continuous
inclusive interval, or −1 at both ends on a miss. This is geometric reach.
Input reactions and ball prediction remain the caller's responsibility.
Native, Node and Chromium agree on [108,240] and [0,99] in a one-second
probe. A moving trajectory beginning mid-split matched the independent
step-by-step trace on all 241 ticks, reachable on [100,174].

The newer scratch overlay (architecture cd4afab, core cb1ad35, ball 77eb7a8,
paddle e0a4351, controls ea9db28, AI 8eb5591 and match de30e69) passed the
native engine suite, 1,201-packet replay and the Chromium D test at 640 × 360.
A neutral 0.55-power serve resulted in paddle events at 96, 306 and 438, then
a point at 501. The third contact was passive with no swing requested. The
native explicit swing test also returned the opponent shot. Next, make
release packet movement and rollback assertions reproducible in this module.

### 9 · Reproducible release parity

The seed and local fixture could pass without checking any movement packets.
After an integrated `npm run release`, run
`RELEASE=1 native/biomech/tests/run.sh`. The optional test requires the
core adapter and ABI v1. It reads the actual starting root, generates a
native trajectory, then replays its movement and swing inputs through
the production WASM bridge twice. Both 3,600-tick runs of the cycle 8
overlay had zero peak position error. A mid-flight checkpoint interleaved
with an unrelated world also matched through 480 native and WASM ticks.
Chromium repeated the 120-tick keyboard drive and release. Next, model a
wide plant after a crossover and a lower stance during retreat.

### 10 · Loaded retreat and wide plant

A studio review of 80 consecutive 25 fps frames described a lowered lateral
retreat, crossover, wide plant and recovery. In this department's test at
32a6839, pelvis compression fell to 0.079 mm during steady retreat with
no model for stance width. Added velocity-dependent knee flexion and a
short loaded plant after lateral deceleration. The mirrored 145-tick
diagonal retreat now holds 24.158 mm of compression, widens to 0.719 m
at tick 210 and recovers to 0.570 m at tick 380. These SI numbers are
simulation choices, not footage measurements. The native and WASM suites,
scratch engine tests, 7,200 packet comparisons and Chromium D input passed.
Next, measure weight transfer during a planted swing and a serve.

### 11 · Planted stroke and toss

The studio's review of a 60-frame replay described asymmetric loading
and a weight transfer with planted feet. Replay duration was excluded
from timing estimates. At 1201df6 a stationary swing held right load at
0.5 and the service drive expired 40 ticks before contact. Latch the
starting blade side and requested power. Transfer load across the base,
using the core cb1ad35 contact ages (17 return, 95 serve) and recover.
At power 0.9 the planted right-side return load moved from 0.6136 at
impact to 0.3389 fifteen ticks later. The service moved from 0.6365 to
0.3454. Mirrored runs agreed, displacement stayed zero, and both settled
within 0.001 of neutral after 105 ticks. Native and WASM suites, 7,200
packet comparisons, Chromium D and native rally replay passed. Next,
test short balls outside the sideline against the rectangular root limits.

### 12 · Side approaches

At eafbaf2 the end-line clamp stopped a player 0.77 m short of the
legal wide target (1.2, 0.84). Allow movement beside the table with a
0.24 m root clearance and a 0.55 m minimum depth from the net. Pick
a safe braking corridor in the overlap and route flank changes behind
the end line. Also clip lateral reach rays against the tabletop sides.
The same approach now settles within 5 mm after 244 ticks. Switching
flanks at 0.65 m depth takes 465 ticks. Five million native stress ticks
with direction changes, swings and splits produced no root incursions,
airborne steering or acceleration above 14.00001 m/s². Native and WASM
fixtures, the full native rally suite and 7,200 packet checks passed.
In the scratch release, Chromium D/W/A/S reached 0.5522 m depth,
stopped at X = 1.0025 m and returned to Z = 1.9481 m. Serving legality
remains the match system's responsibility. Next, check sideline court
coverage and stability during actual replay seeks.

### 13 · Sideline replay coverage

The release trace at fb2dac3 spent 2,176 ticks beside the right sideline
and zero on the left. It never sought prior states. Mirror the second
pass and use the optional engine replay export to seek every tick in
reverse blocks of 240, alternating full and half-tick samples. The new
scratch build combined architecture 48e0af8, core 879b147, ball 3fbc483,
paddle ee23263, controls 53c170e, AI 89c5e1c and match c8f9f24.
Across 7,200 live ticks the peak native position error was zero, with
4,352 sideline samples. All 7,200 seeks were within 1 nm of the native
reference with no clearance violations. The older build without replay
still passes live checks. Chromium D/W/A/S tested 372 ticks beside the
table and returned to Z = 2.0164 m. Next, measure near-corner running
times and investigate motion latency under changing input direction.

### 14 · Corner alignment

Three of 900 native routes at b0eceb1 stalled with up to 1.03 m remaining.
Starting 2.5 mm outside the sideline clearance at end-line depth, a tiny
inward correction prevented any forward step. Prefer the dominant
component when choosing the corridor there. A six-case mirrored regression,
the original 900-route sweep and five million stress ticks passed. The
longest route took 508 ticks to settle within 5 mm. Native and WASM checks,
the cycle 13 overlay release, 7,200 live samples and 7,200 replay seeks
passed. Chromium tested 380 sideline ticks down to Z = 0.55 m and X =
1.0025 m. Next, check whether a short forward step and a braking step
produce distinguishable forefoot loading.

## Forward balance

### 1 · Short in/out step

At b49c072 the reach extent after 20 ticks differed by only 0.2 mm between
opposite 55% depth commands. The qualitative short-step and forward-lean
observation motivates a separate longitudinal transfer model. Estimate
forefoot loading from signed velocity and acceleration, delay shoulder
travel and shift the geometric reach origin. At 55 ticks forward extent
is 0.9901 m versus 0.9212 m on retreat. Forefoot share transitions from
0.4567 at initial push to 0.8263 under braking. Reverse and mirrored
samples pass, and neutral recovery is within 0.1 mm by tick 192. Values
are model responses. GCC, Node WASM, the cycle 13 overlay release, 7,200
live and replay samples each, and Chromium D/W/A/S passed. Next, check
the response to rapid direction changes and braking under a short stroke.

### 2 · Short approach and strike

At 248e135 the short stroke carried the shoulders only 15.8 mm forward
at impact while a no-swing control carried 17.0 mm. Carry positive depth
momentum through the plant on commitment, decay during recovery and clear
on withdrawal. In the 25-tick approach, swing at elapsed tick 18 and 0.9
power, displacement reached 38.2 mm at elapsed tick 35. Retreating before
follow-through cancelled the remaining commitment. Recovery finished within
1 mm in both cases. Native, Node WASM, cycle 13 overlay, 7,200 packet and
seek checks, and Chromium D/W/A/S passed. Next, test switching between
short strokes and wider counters using the reference timing envelopes.

### 3 · Counter exchange

In a stationary 0.85-power four-counter drill, 4d25b1a maintained a flat
0.56 toe share and zero shoulder travel throughout. Added a forward
pressure pulse over preparation, impact and follow-through. Use the
[reference](../reference/calibration.md) midpoint spacings as a stress
case, rounded to 163, 101 and 115 ticks. At each contact toe share was
0.63485 and shoulder travel 13.11 mm. At 16 more ticks travel reached
23.01 mm, recovering below 1 mm by 72 ticks. This test checks timing
and direction. The amplitudes remain model choices.

Native and WASM passed. In an overlay of main cf14115, core e7eff58 and
AI 84634f1 with this module, the engine release checks, 7,200 live and
7,200 replay comparisons and the Chromium D/W/A/S test passed. Chromium
Space generated one serve at tick 177 and a point at 673. Next, check
balance under a heavily loaded stationary shot.

### 4 · Balance reserve under load

A stationary full-power stroke at b073731 retained exactly 1.0 balance.
Use longitudinal and lateral loading to reduce available control during
a stroke. Balance now bottoms at 0.9195 and recovers to 0.9995 by elapsed
tick 200. This exposed a fixture error of 20 nm at tick 86. Its native
player left the grip at the world origin, then assumed a mirrored player
for opposite input. The comparison now reads the ready grip and runs both
drive directions with that grip independently. Peak live error returned
to zero over 7,200 ticks, including 4,354 sideline ticks. All 7,200
replay seeks, native and WASM fixtures, Chromium D/W/A/S and the engine
release suite passed on the cycle 3 overlay. Next, bound shoulder
acceleration through an abrupt plant and withdrawal.

### 5 · Shoulder inertia

At 82f187c the forward-then-backward stroke trace changed relative
shoulder velocity at a peak 185.0726 m/s² when the stroke began. Retain
this velocity across ticks and reserve stopping space near both travel
limits. In 4,212 native approach, split and withdrawal cases the largest
acceleration was 32.0000 m/s², the tuning cap. Peak speed was 0.9292 m/s
and all residual shifts were below 0.1 mm by tick 300.
Native and WASM tests and the cycle 3 overlay release, replay and
keyboard checks passed. On the department branch, npm test reported
154 passes and one skip. The built app entry test passed WebGL2 at
960 × 540 and 390 × 844, plus pause and reset. This checkout still uses
the calibration bridge until the core integrates. Next, distinguish
ground pressure from retained pose values during split flight.

### 6 · Ground contact versus retained posture

At 9b101c1 the side and toe fractions remained nonzero throughout a split
hop. They describe retained pose and cannot alone indicate ground loads.
`pressure(motion)` now separates left/right toe and heel shares, using a
common toe ratio on the two feet, zeroing all four while airborne. The
stroke balance penalty ignores unsupported weights. A 5,000-tick trace
measured 4,680 grounded samples summing to one within 1e−12, and 320 flight
samples summing to zero. This models relative distribution only. GCC,
WASM, cycle 3 overlay release, replay and Chromium D/W/A/S passed. Next,
limit the sharp drop in compression on the first braking tick.

### 7 · Vertical continuity

At 32310c4 lateral braking drove a 258.8417 m/s² downward spike in
pelvis displacement. Track vertical velocity, limit the drop and extension,
and match the discrete ballistic velocity at takeoff and landing. Across
201 native and WASM traces the peak was 9.81 m/s² downward and 23 m/s²
upward. All 1,008 flight ticks matched gravity within 1e−9 m/s². A separate
five-million-tick native sweep stayed within these limits.

The branch calibration build passed desktop and portrait entry, pause and
reset, and 2,400 parity frames (no gameplay events). With e7eff58 and
84634f1, the integrated release matched 2,400 native frames including
23 events and three points with zero peak error. An earlier comparison
had run against the previous WASM before compilation finished. Both
builds completed before the passing rerun. Chromium D/W/A/S, 7,200 live
and 7,200 seek checks passed. Next, check exact movement and recovery
against the merged engine once available.

### 8 · Missing targets and damaged movement state

An invalid tracking sample at 710048b moved the player from (−1.75, 3.80)
almost to (0, 2) after one second. A NaN forefoot share also propagated
into the reach origin. Stop steering on missing X/Z and expose
`tt::biomech::valid(motion)` for checkpoint consumers. A damaged state
resets at the next step, retaining the world root. Invalid queries give
no reach or support. The engine separately owns checkpoint acceptance.
The invalid target now gives zero displacement from rest. Thirteen scalar
corruption cases plus vector, counter and flight-state checks passed.
Native and WASM fixtures, overlay release and Chromium D/W/A/S passed.
The integrated 2,400-frame parity test included 23 events and three
points with zero peak error. Next, quantify any reach discontinuity
when a moving player crosses the side of the table.

### 9 · Reach continuity at table corners

At 6b0e1d7 a 1 mm target change could move the constrained paddle centre
341.829 mm when the shoulder ray grazed the corner at target height 0.46 m.
Cap further travel below the top at seven times the horizontal clearance,
testing the linear envelope at its breakpoints. The gain is a tuning choice.
The same sweep now peaked at 3.961 mm, and six heights in both directions
peaked at 6.130 mm in native and WASM. A separate exploratory million-ray
probe found no under-table intrusion at 17 samples per ray. The combined
engine and AI build passed keyboard side travel, 7,200 release ticks and
seeks, and 2,400 parity frames with zero peak error. Next, check that
checkpoints preserve intermediate support and stroke states during live play.

### 10 · Align weight commitment with rapid returns

At a62e4cf the engine accepted five swing edges starting at tick 105 and
spaced 33 ticks apart. Only two restarted movement loading. Track service
recovery separately and accept the next return as soon as its blade action
can begin. The new integration probe restored all 640 checkpoints before
advancing each tick and compared both athletes' movement, roots and paddle
centres. All five accepted swings now relatch, including the first tick
after service. The probe covered 16 airborne and 47 plant ticks.

Run `ENGINE=1 native/biomech/tests/run.sh` with all five native systems
present. The temporary integration build used core 017e181e and AI d25878e
on cf14115. Native and WASM movement tests passed. Chromium D/W/A/S, 7,200
live and replay samples and 2,400 parity frames (24 events, 3 points, zero
peak difference) passed. Next, measure approaches to a moving intercept
when the player must reverse through a side lane.

## Third series · Intercept tracking and reversals

### 1 · Enter a side lane without stopping short of the corner

At 267f7b8 a target 1.0025 m from centre and 0.65 m from the net
took 186 ticks to enter its lane and 300 to settle from ready. Approach
the inside corner along the end line with up to 10 mm outward clearance.
Both directions entered at tick 141 and settled at 278, trading 44.718 mm
of peak lateral excursion for a quicker approach. In an exploratory
8,000-run sweep with varied starting velocities and goals, mean settling
fell from 284.21 to 272.88 ticks and the number of cases taking at least
540 ticks fell from 12 to 2. Peak acceleration remained 14 m/s².

The release test now drives two successive assisted sideline approaches
through real input packets in both directions. The disposable build on
cf14115 with engine 017e181e and AI d25878e passed Chromium D/W/A/S,
7,200 live and replay samples with 4,058 side ticks, 640 checkpoint restores
and 2,400 native/WASM parity frames with zero difference. The packet test
uses commands from the native tracker. The AI selects its own commands.
Next, remove acceleration spikes in pursuit of a slowly moving target.

### 2 · Continuous input filtering

Tracking a target oscillating laterally by ±0.1 m at 8 rad/s for ten
seconds produced 613 changes in acceleration over 5 m/s² per tick
after the one-second warm-up. The binary filter repeatedly released and
re-engaged. Fade its effect with both speed and requested change while
retaining immediate release and strong direction changes. The same probe
now counted 11 spikes. Gait changes fell from 325 to 68 and peak error
from 23.6 to 23.162 mm. Existing analog jitter and immediate release tests
passed. The combined build again matched 7,200 release samples and seeks,
640 restores and 2,400 parity frames. Browser movement passed. Next, check
for false ready stances when controls reverse through zero velocity.

### 3 · Keep the gait active through direction changes

Over 131 reversals after 30 through 160 outward ticks the controller
reported ready for 132 ticks despite sustained inward input. There were
231 gait intervals shorter than four ticks after reversal. Apply hysteresis
to braking and require both resolved speed and feasible command to settle
before declaring ready. The probe saw zero false ready ticks or short
intervals, with all releases settling correctly. Moving-target gait
changes fell from 68 to 22. Native, WASM, browser, 640 restores, 7,200
release samples and seeks and 2,400 parity frames passed again. Next,
inspect short primary-foot intervals during release and reversal.

### 4 · Finish support cleanly at a stop

Across 131 releases and 131 reversals, twelve primary-foot intervals
were six ticks or shorter, with a two-tick minimum. Predict speed
30 ms ahead from the along-motion acceleration as each interval ends.
Settle into double support when a new interval would end immediately.
The same probe retained 875 intervals with a minimum of eight ticks and
zero intervals of six ticks or less. The pursuit test still had 22 gait
changes and 11 acceleration spikes. Browser movement, 640 restores, 7,200
live samples and seeks and 2,400 parity frames passed. Next, measure how
much braking and push-off time is spent on the tick that reverses direction.

### 5 · Share one tick between braking and the next push

For 71 of 131 reversal timings, the last braking impulse also accelerated
the athlete in the new direction at the higher braking rate. The worst
tick required 1.410 times its available duration, or 2.021 times during
an active swing. Project incoming velocity along the change in drive.
Spend only its cancellation time at braking strength, then use the
remaining duration at the balance-limited drive rate. Both sets of 131
reversals now fit in one tick. Pursuit spikes increased from 11 to 19,
still below the limit of 24. Peak tracking error held at 23.162 mm.
Native and WASM tests, browser D/W/A/S, 7,200 release and replay samples,
640 restores and 2,400 parity frames passed. Next, reduce small-target
acceleration transients while preserving tracking accuracy.

### 6 · Damp the last millimetres of the approach

With the new push-off limit, the pursuit probe still had 19 acceleration
changes above 5 m/s² in a tick. Extend the braking horizon by at most one
tick within the last 5 mm, and confirm low speed over adjacent samples
before switching to ready. The ten-second probe now measured zero spikes,
16 gait changes, and 23.164 mm peak error (0.002 mm more than cycle 5).
Static precision and immediate keyboard-release checks passed.

Re-tested on 0b0176b with engine a7753ba4 and AI 32eb5798 staged together.
The actual browser accepted D/W/A/S and entered and exited the side lane.
Native and WASM movement fixtures, 640 restores, 7,200 release samples,
7,200 replay seeks and parity over 2,400 frames, 24 events and three points
passed. Next, observe planted feet and grip alignment on the skinned
athletes during high-speed depth reversals in the live WASM court.

## Fourth series · Depth changes and recovery

### 1 · Keep the knees flexed through a fast approach

A W/S direction change at full speed produced as little as 0.9 mm of
native pelvis compression in ticks 250–310 because acceleration fell
to zero at cruise. Blend a 32 mm forward-speed term with the existing
braking compression using their maximum. The minimum rose to 30.155 mm.
This changes the native reach origin. The v1 packet does not expose
compression to the presentation.

Run `node native/biomech/tests/court.mjs` from a complete game after
`npm run wasm`. The observer taps the Vite entry after the paddle module,
drives real D/W/S keyboard events and samples actual skinned foot and hand
bones. For local visual inspection set CAPTURE to a scratch path prefix
outside the repository. The script never modifies the pose.
The initial comparison used 0b0176b with core a7753ba4 and AI 32eb5798.
Across 152 samples through tick 724, hand-to-grip error and movement over
95 unchanged, grounded anchor pairs were each below 0.01 mm. The player
remained bent at the turn. Both ankles rose over 10 mm above their resting
height in 26 samples before and after the change. Both were over 40 mm
high at ticks 580 and 648 on the baseline despite no native flight.
The ready player's free hand extended behind the torso near the net.
These are separate presentation and service-placement review items.
Next, measure the acceleration change when depth drive reverses.

### 2 · Reduce the acceleration jump at a reversal

The D/W/S sequence changed depth acceleration by up to 23.953 m/s² in
one fixed tick. Limit the onset of depth braking using the previous
acceleration, fading by depth contribution while leaving mandatory court
braking and lateral controls unchanged. The peak fell to 12.371 m/s².
The final root moved from Z 1.4886 to 1.4745 m. Native and WASM fixtures,
640 restores, 7,200 live samples and seeks and 2,400 parity frames passed.
The same five inspected court views showed the player turning low and
recovering upright. Grip and planted movement remained below 0.01 mm over
152 samples and 95 grounded pairs. Both ankles still cleared 10 mm in 26
samples. Next, inspect the final speed change on release.

### 3 · Taper the end of a stop

Across 116 stops from 90% forward and backward commands the final
nonzero braking magnitude reached 13.580 m/s². Scale the terminal
braking limit by the square root of remaining depth-speed change, with
a 2 m/s² floor. Peak terminal acceleration fell to 3.743 m/s². The
longest stop took two more ticks (52 versus 50). Excess over the
constant-rate stopping distance stayed within 7.189 mm. The original
W/S probe now peaked at a 10.959 m/s² change per tick.
Native and WASM suites, the 640 restores, 7,200 live and replay samples
and parity over 2,400 frames passed. Five court views and 152 samples
showed a similar low turn and upright recovery, with 95 grounded pairs
under 0.01 mm slip and unchanged overlap. Next, align the native
settling interval with the observed post-stop step.

### 4 · Hold the settling stance after a hard stop

At tick 648 the presentation was still taking a settling step, while
native compression had fallen to 0.8 mm. Retain the depth braking load,
unloading over as much as 160 ms when stopped or 55 ms during a new push.
A split transfers support immediately. At tick 648 the motion retained
12.446 mm compression and 0.625 m stance width, returning to neutral
by tick 724. Added this load to validation and rollback comparisons.
All 640 restores, 7,200 release ticks and seeks, 2,400 parity frames and
both movement builds passed. All five inspected views showed comparable
turn and release poses. The unchanged court sample recorded 95 grounded
pairs below 0.01 mm slip and 26 raised-ankle samples. Next, check whether
a fresh depth push starts from the foot already carrying the load.

### 5 · Preserve the loaded foot across depth reversals

Of 1,728 reversals at different run lengths and release intervals,
624 started the next push on a foot carrying under 45% load. Prefer the
loaded foot on a depth restart if the previous load differs from neutral
by more than five percentage points. The minimum first-tick share rose
from 40.16% to 45.45%, with no starts below 45%. Lateral push selection
remained unchanged. An exploratory five-million-tick mixed-input run
found no acceleration beyond 14 m/s², court incursion or airborne
steering in 161,387 airborne ticks.

The combined game passed native and WASM tests, 640 restores, 7,200 live
samples and replay seeks and 2,400 parity frames with zero difference.
Five inspected browser views showed the low approach and recovery.
The skinned player maintained grip and planted-anchor drift under 0.01 mm
across 152 samples and 95 unchanged anchor pairs. Simultaneous raised
ankles persisted for 26 samples. This needs a presentation-side check.
Next, exercise recovery immediately after a rally stroke and compare grip
and foot anchors across the point transition.

## Fifth series · Cross-body paddle clearance

### 1 · Keep late returns in front of the jersey

A real browser serve followed by W, D and a late J drive on tick 432
showed the paddle disappearing behind the torso. On the combined build
(0b0176b, core a7753ba4, AI 32eb5798 and motion f7fce29), the posed
jersey had eight vertex samples inside the paddle cylinder at ticks
468, 475, 480 and 486. Reserve space in front of the trunk with tapered
side and height margins. Report body limitation separately from table
obstruction. On repeat the blade remained visible and no jersey vertex
was inside the cylinder across 37 sampled frames. This checks sampled
vertices, not all triangle intersections or the rendered cloth shader.

In a separate scripted sweep of 760 lateral approaches and drive timings,
near-player non-service paddle events fell from 246 to 238. Of eight
lost contacts, seven had had the blade centre behind the root. The eighth
was 22.5 mm in front and 264.6 mm out to the side. A million generated
endpoint projections were stable on reprojection. The event changes need
review together with approach timing. Next, inspect the segment between
the prior position and a constrained target.

### 2 · Route the approach around the trunk

The blade follows a speed-limited path. Its segment could cross the torso
even when both endpoints cleared it. In 49,972 simulated return and
recovery samples, 834 were inside the tuned clearance by over 1 µm, with
258 over 50 mm and a 184.55 mm maximum. During an active return, steer
toward the first boundary if the line passes behind it. The same sweep
now showed 321 inside, none over 50 mm, with a 48.10 mm maximum.
The 760 cases produced 235 near-player non-service events. The browser
still showed the blade in front of the shirt. No jersey vertices entered
the blade across 37 frames. A slow 3 m/s test still fell short of the
clearance by 28.458 mm after weight recovery. Next, decouple grip recovery
from weight transfer.

### 3 · Retain routing through the entire recovery

The weight shift ended before the slower blade arrived at guard. Preserve
a separate grip recovery flag in the rollback state, clearing it as the
blade returns forward. With a 3 m/s return from a wide backswing, maximum
clearance shortfall fell from 28.458 mm to below 0.001 mm. Across 49,972
game samples the shortfall count fell from 321 to 276. The worst still
reached 48.10 mm on low returns. The same 37-frame late-drive check
showed no sampled intrusion. Next, cover vertical transitions.

### 4 · Include the lower and upper edges of the trunk

A low recovery can pass behind the jersey as it rises even with no
lateral movement. Evaluate the two height transitions in addition to the
two lateral transitions. The new low return test reaches guard at 3 m/s
without crossing the modelled clearance. In the game sweep 56 of 49,972
samples fell short, with a 9.56 mm maximum. The W/D/J browser drive
produced zero intruding vertices in 37 frames and grip error below
0.01 mm. In a wider generated test, however, 2,809 of one million
active requests produced a waypoint outside the reachable ellipsoid.
Next, constrain the entire route and check reprojection.

### 5 · Shorten the sweep along a safe line

Steer the blade forward by the minimum slope that clears all four changes
of boundary. Shorten along that direction if a table edge or the reach
ellipsoid limits travel. With a generated mixture of valid and awkward
origins, a million reprojections had zero failures. The largest change
for a 1 mm target adjustment fell from 1.013 m to 20.0 mm in that sample.
The committed native and WASM regression checks 10,000 mirrored requests.

After syncing to a079f7d the browser drive still showed no vertex
intrusions across 37 samples, with grip error below 0.01 mm. The
760-case sweep produced 237 non-service contacts, 19 clearance shortfalls
in 49,972 samples and a 1.43 mm maximum. Native and WASM agreed exactly
for 2,400 frames with 24 events and 3 points. Next, examine those small
shortfalls while the shoulder moves forward.

### 6 · Account for forward lean on low returns

When shoulder travel was positive a previously tangent path started
inside the moving limit. Forcing the blade directly out suppressed
seven additional contacts. Instead project 25 ms of forward travel,
capped at the existing 80 mm shoulder limit. With the same 237 contacts,
none of 49,972 returning samples failed the instantaneous clearance
check. The drive still showed zero sampled jersey intrusion in 37 frames.
The 25 ms horizon is a simulation setting.

A separate service sweep exposed a blocking regression in this series.
Moving or standing close to the table, 314 of 558 scripted serves missed
the blade entirely. Others hit too early. Next, preserve the service
motion prescribed by the engine and verify the exact contact tick.

### 7 · Protect the engine's service timing

Retain the prescribed service trajectory through age 103, including
reach and table bounds. The 558 cases covered straight and diagonal
approaches of 0–120 ticks, zero or 80 ticks settling and three powers.
All 558 now matched baseline first contact at age 95, 471 first table
contacts and peak depth speed of 4.1 m/s. The committed checkpoint
probe checks 72 of these cases. Native and WASM matched for 2,400
frames and all 640 native restores passed. Return clearance remained
intact with 237 contacts and zero sampled jersey entries in the browser
drive. Next, test the rendered close service and low drive directly.

### 8 · Follow the jersey down on a low return

The browser trial with W, D and a late J drive on tick 491 found eight
sampled vertices inside the blade. The lower edge had been fixed at
840 mm. Extend protection to table height at the end line and blend
toward the previous limit as the athlete rounds a corner. At 708 mm
minimum observed blade height, the same 37 frames now had no sampled
entries, with 50 planted ankle pairs, grip error and slip both below
0.01 mm. In the separate W/S reversal the current rig had 142 planted
pairs and 2 of 152 frames with both ankles over 10 mm higher than rest.

Run `node native/biomech/tests/court.mjs` after `npm run wasm` in the
complete checkout, optionally passing `late`, `low` or `serve`. The
close service at 1.61 m hit at age 95 but produced seven sampled jersey
entries in 22 frames. The prescribed blade is inside the shirt during
preparation. Coordinate service pose and release placement with animation
and core. The service observer reports this separately.

Two million general reach probes had no invalid repeats. A subsequent
million focused on the side and end line intersection found 754. Next,
reconcile the redirection with the table bound.

### 9 · Reconcile body redirection with the table corner

A low reach from beside the table could initially clear its corner.
Moving that blade forward could put the forearm back through the edge.
Recheck redirected endpoints and shorten along the same request until
both limits hold. The focused million-case sample had zero invalid
reprojections. Add 10,000 mirrored corner cases to both builds. The
browser low drive still cleared the jersey with 50 planted pairs and
no two-ankle rises over 10 mm in 37 frames. Perturbing each request by
1 mm still changed the speed-limited first step by up to 24.026 mm.
Next, soften this response as the player moves around the table.

### 10 · Ease the step around the table corner

Blend in additional low-reach clearance over 80 mm above the tabletop
as the athlete moves beside it. A 1 mm target perturbation in the same
million corner requests now changed the first speed-limited blade
displacement by at most 3.065 mm. The proposed endpoint can still shift
by 283 mm when a grazing route becomes blocked. The speed-limited
movement is the relevant quantity for the game. The two committed
10,000-case sweeps measured peaks of 0.937 mm and 1.166 mm. The low
browser drive still had 50 planted pairs, no sampled shirt intrusion
and 708 mm minimum blade height. Next, inspect native pelvis response
during the lowest strokes.

### 11 · Share the low reach with both legs

A low drive at tick 492 held exactly the same 34 mm of native knee
compression as a level return. Blend in a stance-width and pelvis target
from the previous physical blade height. Keep the existing acceleration
caps, then release the stance as the grip returns to guard. The same
native trial reached 81.5 mm compression at the lowest blade sample.
A sustained synthetic drop held 99.56 mm compression and a 642 mm base.
On the live browser drive at tick 491 the minimum observed height changed
from 708 to 678 mm. All 37 frames had zero sampled shirt intrusions,
with 50 planted pairs and grip error and slip below 0.01 mm.

This controller limits the blade centre. For the next task, measure
the actual rim and handle envelope around the table. A separate sweep
of 1,520 approaches including withdrawals had zero centres but 1,359
rim and 9,734 handle samples below the tabletop within its horizontal
footprint in 134,826 live ticks. This is a conservative volume test
which also counts points below the slab. Distinguish actual intersections
before tuning. Keep the separate service-pose issue visible to core
and animation.

## Sixth series · Short receives and wrist continuity

### 1 · Evaluate the raised blade before planning the torso path

The new engine in 956c56e already rolls the wrist on short returns.
In two game sweeps, 174,434 and 128,646 live return ticks had zero
sampled paddle vertices in the 28 mm deck. An earlier experimental
handle-height restriction was therefore discarded. The core's
post-point blend still showed sampled handle overlap on 233 and
229 ticks respectively. That blend bypasses reach().

Near the end line the engine could raise a blade after the torso
test. Model that lift in the reach query for active returns, keeping
the free path from low starts and the scripted service. In 760
approaches the 258 modelled shortfalls in 53,167 return samples fell
to zero, preserving all 250 non-service near-player contact events.
Sampled in-rally deck overlap remained zero in both sweeps. Post-point
overlap counts were 229 and 237. No claim of exact mesh separation.

The original short trial now bottoms out at 847 mm. Retain that trial
as `short`, and withdraw with S before the `low` return to keep its
sub-840 mm gate. At `node native/biomech/tests/court.mjs low` the blade
reached 760 mm with 47 planted pairs. `short` had 50 pairs, and `cross`
at tick 510 had 51. Grip error and planted slip stayed below 0.01 mm
and no jersey vertex entered the blade. The cross-body pose visibly
kept the blade farther in front. Next, measure the release of the
wrist roll as the player returns to guard.

### 2 · Wrist release at the guard transition

The first neutral target could drive a 22.53° roll in one 240 Hz update. In 1,520 native left/right drive trials, ease extension toward neutral over 15 ticks. Peak guard palm speed fell 13.57 → 8.05 m/s and the largest consecutive velocity difference fell 13.39 → 7.21 m/s. Its 95th percentile rose from 0.36 to 0.43 m/s. Palm sampled 130 mm along the handle. The actual 640×360 keyboard trial (drive tick 500, point tick 534) showed the hand still low beside the table edge at the start of recovery. Across 39 browser samples there were 60 planted pairs, grip error and planted slip below 0.01 mm, no embedded jersey samples. Mirrored guard tests and integrated checkpoint checks passed. Next inspect the separate peak at stroke onset.

### 3 · Low drive onset

Spread the initial height command over five 240 Hz ticks and keep the ramp below the reach centre. For 1,520 trials, peak hand speed dropped from 15.28 to 12.22 m/s. Peak tick-to-tick velocity difference fell from 15.89 to 11.41 m/s, although its 99th percentile rose from 6.91 to 7.24. A million seeded opening queries reprojected without error. Of the prior 250 contacts in the 760-approach set, all 249 during the commanded stroke remained. One later touch 246 ticks after input disappeared. The tick-424 keyboard trial in Chromium showed a crouch with the blade coming up by the end line, 52 planted pairs in 39 samples, grip error and planted slip below 0.01 mm, and zero sampled jersey entries. This was a miss.

Correction to the previous checkpoint note. The legacy approach check failed on the same 42 of 72 inputs on unmodified 956c56e and on cycles 2 and 3. The engine latches service until planted. Time first contact from the actual toss event, require a single toss and bound the separate request-to-plant delay by one second. All 72 now contact exactly 95 ticks after release, with a maximum 181-tick plant and 640 exact restores on both base and candidate. Native/WASM parity was exact over 2,400 frames. Next address the return constraint's sensitivity to small guard offsets.

### 4 · Recovery with off-centre guard targets

A 1 mm guard adjustment changed the immediate destination by 640 mm. Limit the release distance along the cleared route for all guard offsets. If a moving start is already outside the reachable volume, shorten from its projection, preserving table and torso priority. Rejecting an obstructed intermediate position outright caused a 772 mm jump in a random stress set. The bounded search reduced that maximum to 86 mm in the same million arbitrary starts across all 14 recovery ticks, with zero repeated-projection failures. This worst case includes illegal initial positions. The targeted 1 mm guard adjustment now changes the destination by 0.003 mm. Peak palm speed after the command plus 33 ticks stayed at 8.04 m/s.

At 640×360, the player reached across the table on a moving tick-374 drive and touched the ball on tick 392. The ball clipped the net before landing on the opponent's half. The player then withdrew 705 mm with the paddle returning in front. In 49 sampled frames, no sampled blade/jersey entries, 57 planted pairs and peak ankle movement of 1.51 mm in 3D. The simultaneous ankle rise around the next opponent contact merits a separate horizontal drift check. Native/WASM parity was exact over 2,400 frames. Next turn this successful return into a repeatable integration gate.

### 5 · Exercise a successful return and score motion separately

A grip alignment check alone can miss hand snaps. Add a 108-drive 240 Hz gate to `ENGINE=1 native/biomech/tests/run.sh`. Across 5,952 rally samples, unchanged 28 paddle hits and peak root speed 3.052 m/s versus 956c56e. Peak hand speed fell 15.28 → 12.22 m/s, tick velocity change 15.89 → 11.41 and recovery speed 13.57 → 8.04. These are engineering regression limits, not measured athlete maxima.

Run `node native/biomech/tests/court.mjs return` after building WASM. Require a moving swing, an actual near contact, a retreat, grounded ankles and grip continuity. In 49 samples from the 640×360 game the hand moved out over the end of the table and returned to the right hip. Tick 392 contact, 674 mm retreat, 55 planted pairs, horizontal slip and grip error below 0.01 mm, ankle displacement 1.51 mm including vertical lift. Peak sampled hand and root speeds were 7.91 and 2.88 m/s. No jersey vertex entered the sampled blade volume. Browser sampling varies slightly with scheduling.

Across the engine's 12 seeded matches, clean contacts below 1 m fell from 2,311/3,196 to 2,244/3,186. Higher contacts were 955/971 versus 938/958. Next check whether the opening limit costs low pickups out of wrist-roll range.

### 6 · Retain full pickup height outside the wrist-roll range

The same opening delay applied even where the engine no longer rolls the wrist. Scale the dip budget by extension, with mirrored tests for a 790 mm pickup on the first tick outside the roll band. Peak hand speed in the 108-drive fixture remained 12.22 m/s with 28 hits and peak velocity change 11.41 m/s. The 760-trial set retained 249 commanded contacts without a model clearance shortfall. Native/WASM matched on 2,400 frames, 7,200 movement ticks and 7,200 seeks. All 640 restores and 72 serves passed.

In the first 12 seeded matches, 2,466/3,424 low contacts were clean. In 24 additional seeds, 4,437/6,251 were clean vs 4,824/6,819 on base. Combined rates were 71.35% vs 71.24%. The sample paths differ, so there is no evidence for a material shift in clean-return rate. No sampled deck entries in 174,465 drive and 128,569 mixed live ticks. The independent engine post-point blend still put the handle in the deck in 237 and 246 ticks respectively. Share that result with core.

In the Chromium low-drive view the player moved away from the table with bent knees, took the blade past the leading knee and missed the departing ball. The separate tick-374 return fixture remains the positive contact control. Next inspect hand and root motion as the core changes from point recovery to service positioning.

## Seventh series · Braking and outside-foot support

The [movement ledger](../reference/calibration.md#timing-and-movement)
distinguishes a wide loaded retreat from a compact shuffle. It gives no
measured foot speeds or forces. The settings below are simulation choices.

A cut unloads the previous push along the new force direction. Canceling
it before momentum reverses briefly damps the renewed push. Releasing
the stick still requests zero velocity immediately. Lateral braking
grades the existing 48-tick hold over 1.35–2.15 m/s and 40–80% of the
14 m/s² braking budget. The retained weight shift reduces balance even
without a swing. The footstep observer estimates the same hold from roots.
Snapshot v1 still has no native pressure or stance fields.

Run `WASM=1 RELEASE=1 ENGINE=1 native/biomech/tests/run.sh` after
`npm run release`. Compared with 8f98c201, the largest first-tick
acceleration change in 300 mirrored cuts fell from 24.254 to 11.321 m/s².
The largest travel beyond the constant-braking estimate increased from
1.093 to 14.109 mm. In 901 stops spaced 1 mm/s apart, the largest change
in peak stance width fell from 150.941 to 5.811 mm. The 1 m sprint and
release still take 107 and 73 ticks.

Run `node native/biomech/tests/court.mjs cuts` to check repeated D/A
changes through Chromium. Set `CAPTURE` to a path prefix outside the
repository for five screenshots. The test reports the rendered root at
each sampled turn and checks horizontal ankle drift between unchanged
planted anchors. Run `AUDIO_NATIVE=1 npm test -- tests/audio/native.test.ts`
to compare footstep timing and position against native support.

## Cross-body reach and wrist roll

The [movement ledger](../reference/movement.md) distinguishes compact counters
from wide recoveries. It provides no measured arm span. The right shoulder
offset (192 mm) and blade-to-palm distance (130 mm) come from
[the rig](../../src/animation/rig.ts). The shoulder reference sits 180 mm above
the existing reach centre and follows its depth, compression and lift. The
1.18 m combined torso and arm allowance is a simulation choice. It includes
trunk rotation and translation.

`reach` first applies the balance ellipsoid. It then shortens the same ray
to leave room for the full handle as the engine rotates the wrist. The
shoulder reference stays over the lateral root offset so foot loading
cannot add the same travel twice. `Reach::effort` still describes the
ellipsoid alone. Use `reachable` for the full decision, including in
`forecast`. This constraint covers a blade centre and its grip. Collision
detection and the final pose remain with their respective solvers.

Run `WASM=1 RELEASE=1 ENGINE=1 native/biomech/tests/run.sh` after a release.
In the running backhand probe, maximum grip distance from the shoulder
reference fell from 1.2504 m on `8f98c201` to 1.1792 m. Both runs retained
one return contact.

For a missed second attempt, run `node native/biomech/tests/court.mjs lunge`.
Set `CAPTURE` to a path prefix outside the checkout for six Chromium frames
and a JSON trace. With the same keyboard drives at ticks 340 and 385, the
largest sampled hand displacement across the root fell from 1.043 m to
0.928 m. The first sample back at least 200 mm on the racket side moved
from tick 513 to 505. Both runs awarded the point to the far player on tick
523. These values describe one 640 × 360 browser trace. Frame sampling
can vary with scheduling.
