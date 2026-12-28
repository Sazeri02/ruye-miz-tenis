# Paddle contact

## Engine handoff

Include `paddle/paddle.hpp`. Call `tt::paddle::sweep(ball, before, after, dt, equipment)`
for each candidate paddle, using the current ball and the two player poses
that delimit the same interval. Only use a result if `hit` is true. Compare
`time` in seconds with table, net and opponent times. To resolve the earliest
paddle event, append `tt::paddle::apply(ball, contact, side, tick)` once to
the engine's event list and integrate the remaining fraction of the tick.
Flight, player motion, and score transitions remain the engine's responsibility.

The collider is an extruded ellipse centered on PlayerState.paddle. Local
+Z is front, +Y points up the blade. Rotation is shortest arc in world space.
Input poses prescribe the blade motion. The ball is a thin shell, and its
contact velocity includes spin. Friction is capped by the normal impulse.
Blocks, loops, chops and sidespin come from the relative motion at contact.
Profiles are provisional game inputs. No exact impact coefficients, spin or
timing were inferred from video. The grip is enabled by default.

## Match rubber and spin transfer

Both faces default to `matchInverted`. It keeps the original low-speed
restitution (0.81), friction (1.15) and full grip. The 4 m/s onset keeps
soft contacts on the original response. The 40 m/s loss scale and 0.12
ceiling on elastic shear return are provisional tuning choices. The
[counter-loop annotation](../reference/calibration.md) leaves the angle
conventions and spin axes unresolved. It cannot identify these parameters.

For closing speed `u` along the contact normal and absolute projection
`p` of that normal on the blade axis, use `c = max(0, u*p - onset)`.
Normal restitution is `e = e0 / sqrt(1 + (c/lossSpeed)²)`. Brushing faster
along the face does not directly increase this loss. At the rounded edge,
blend face and wood responses with face weight `p²`.

On a prescribed flat face, stopping contact slip takes tangential impulse
`S = mass * |slip| / 2.5` for the thin shell. During compression the friction
budget is `B = friction * mass * u`. When slip stops early, the match rubber
requests an additional fraction `0.12 * (c/u) * (1 - S/B)` of the stopping
impulse. The extra fraction is zero when `S >= B`. Slip can still stop during
rebound. Gross sliding uses the final Coulomb limit `B * (1 + e)`.
With recoil enabled the contact solve also accounts for the change in
normal load caused by off-centre braking. The same impulse changes velocity
and spin in both paths. A passive block can retain incoming rotation even
when the ball reverses direction, giving backspin in its new travel frame.

For comparisons, select `inverted` explicitly. Profiles with zero
`compressionOnset` retain fixed tangential return and apply any configured
`lossSpeed` to the whole closing speed. A zero loss scale disables speed loss.

Run `bash native/paddle/tests/run.sh` for the diagonal slip sweep, rim checks
and [paired loop, push and block flights](../../native/paddle/tests/strokes.cpp).
These synthetic flights compare the same incoming ball and paddle motion
at both ends. Run `bash native/paddle/tests/engine_counter.sh` for integrated
impulse and spin checks. To test repeated contacts under pressure, run
`bash native/paddle/tests/engine_pressure.sh --wide --require-live`.

## Evidence

Run `bash native/paddle/tests/run.sh` from the repository. With em++ available,
the same fixture also runs in Node using WebAssembly. The integration fixture
consumes the shared Snapshot and checks a near-side return and its StudioEvent.
Baseline 103eb86 has only a clock export. The game loop is not wired yet.

### Cycle 1 · Continuous contact

A 55 m/s shot travels about 229 mm per 240 Hz tick and can clear the
52 mm centerline collision interval between samples. Implemented a swept
sphere against a moving extruded ellipse with spin and surface velocity.
Both native and Emscripten 4.0.10 pass 40 checks including a 64 mm approach
within 0.2 ns of analytic time, plus five m/s upward brush resulting in
+150 rad/s X spin under the default test profile. Native CMake smoke and
npm run release passed. Next, measure narrow-phase cost and grazing stability.

### Cycle 2 · Translation fast path

On 30,000 known moving-face crossings, the initial recursive solver missed
none but took 1,968 ns per call on this host with 7.75e-12 s maximum time error.
Solved the translating slab entry directly when inside the ellipse. The same
native run measured 300 ns per call, 1.58e-16 s maximum error and no misses.
The WebAssembly fixture also missed none with the same maximum time error.
These are individual local measurements, not browser timing guarantees.
All 40 original checks and release build passed. Next, measure rim transitions.

### Cycle 3 · Corner response

At 10 m/s normal incidence, tracing both corners in 0.5 degree increments
exposed a 2.8 m/s speed jump and two incorrect edge labels. Added continuous
rubber/rim interpolation by squared normal projection, with faceWeight on the
contact for downstream use. Across 364 cases the maximum adjacent jump was
0.02443 m/s with no misses or incorrect edge labels in native and Wasm tests.
Earlier suites, CMake smoke and release passed. Next, check rotating re-entry
after a ball starts exactly touching but moving away.

### Cycle 4 · Re-entry during rotation

A separating ball exactly touching at the start could be caught again by a
turning face in the same tick. All 512 constructed returns went undetected.
The solver now skips the guaranteed separating interval using its projected
acceleration bound and continues the search. Against explicit trigonometric
roots the maximum error was 3.79e-10 s, with zero missed returns and zero
false events on 512 shortened swings, native and Wasm. Prior suites and
release passed. Next, exercise gameplay input boundaries and invalid states.

### Cycle 5 · Input stability and energy

Thirteen of 24 malformed queries produced hits with invalid coefficients,
spin or dimensions. Added finite input and result validation. All 24 now
return a miss. Across 8,192 stationary-face cases, no friction-cone,
axial-spin or kinetic-energy violation exceeded the fixture tolerances.
Maximum outgoing/incoming energy ratio was 1.0, including the lossless profile.
Native, Wasm, CMake and release checks passed. Next, quantify how much a
constant-velocity sweep can differ from spin-dependent curved flight.

### Cycle 6 · Curved flight

In an isolated composition of engine c7a117e and ball b97b1de, 250 returns
with spin and drag exposed up to 0.52434 m/s error in final Z velocity
when a straight-line prediction skipped the incoming flight integration.
Added `sweepFlight(start, freeEnd, before, after, dt, equipment)` to interpolate
position and velocity using cubic Hermite coefficients and spin linearly.
Pass `ball::flight(start, dt)` as freeEnd, sharing that prediction between
both players. Retest after any earlier table, net or other contact.
The existing linear sweep remains available with no change to its signature.

The optional ball_adapter fixture compared to RK4 flight at known impact
times. Maximum Y error was 1.14e-9 m and rebound Z error 5.4e-6 m/s in
both native and Wasm builds. In an isolated copy of engine::tick with the
new call substituted, final Z error fell to 5.384e-6 m/s with 250/250 hits.
Engine adoption remains separate. The baseline fixture also passed 512
analytic cubic returns and both interior-extremum controls. CMake smoke,
release and earlier suites passed. Next, bound grazing path search cost.

### Cycle 7 · Tangent sweeps

Spinning about the face normal while a ball skimmed the face at exactly
one radius produced a false hit. Replaced interior boundary tolerance with
a penetration check, and bounded curvature along the support normal.
All five exact, clear and penetrating test paths now classify correctly,
including a 100 nm inward offset. The native group took 0.045 ms versus
0.736 ms in an earlier local run. The rotating-return maximum time error
was 3.22e-10 s. All prior tests, release and the isolated 250-shot engine
comparison passed. Next, compare centered and off-axis responses with
finite blade inertia.

### Cycle 8 · Off-axis impacts and finite blade inertia

A prescribed face returned 8.1 m/s both at the center and 70 mm off axis
for a 10 m/s incident test. Added optional `Equipment.effectiveMass` in kg.
A positive value uses an elliptical cylinder's inertia tensor and a coupled
impulse solve with friction limits. `Contact.deltaVelocity` and `deltaOmega`
give the instantaneous world-space blade response for the caller. The
prescribed-pose path stays the default. The model approximates the held
blade and excludes the hand and handle.

With an illustrative 0.17 kg mass the two rebound speeds became 7.817 and
6.904 m/s. Of 4,096 native and Wasm tests, none exceeded energy or friction
bounds. Maximum momentum residuals were 5.56e-17 kg m/s and 9.34e-18 kg m²/s.
Maximum relative normal velocity error was 2.84e-14 m/s. All existing
suites, CMake and release passed. Next, evaluate driven swing trajectories.

### Cycle 9 · Elastic tangential transfer and integrated play

Grip alone saturated at zero separation slip. In a 9 m/s vertical brush the
default and a higher grip request both produced 270 rad/s. Added an explicit
bounded tangentialReturn fraction. At full grip and 0.4 return this test now
yields 378 rad/s, with the Coulomb limit still enforced. Default profiles
retain zero return. Across 81 sweep, cut and spin combinations the maximum
separation slip error was 3.58e-15 m/s, and the sliding control stayed capped.
The 4,096 finite-inertia checks now also vary tangential return.

Both standalone suites and the release passed. In an isolated build with
architecture cd4afab, engine cb1ad35, ball 77eb7a8, biomechanics 08eaa65,
controls ea9db28, opponent 8eb5591 and match de30e69, the engine's native
and Wasm contact, timed swing, and replay checks passed. Headless Chromium
at 800 × 480 received one Space serve at tick 108, alternating contacts at
203, 414 and 543, four table bounces and a point at 607.
Next, compare the annotated backhand speed and spin to a range of possible
direction conventions without using it to tune every equipment preset.

### Cycle 10 · Speed-dependent loss and reference sensitivity

Studio-provided annotations from one slow-motion backhand give incoming
5.2 m/s, 3,605 rpm and −17.3°, outgoing 17.33 m/s, 6,437 rpm and −8.9°,
blade plane −65°, swing −27.9° and 14.2 m/s. The signs, 3D axes, camera
projection and exact measurement errors are unresolved. The source reports
1,500 fps capture, encoded at about 29.97 fps. No timing or spin was
estimated from encoded playback. The laboratory reference reports visible
deformation, with no quantitative dwell time assumed here.

The test takes one possible 2D interpretation, a descending incoming ball,
an upward brush, a normal tilted down 25° and reversing X spin. A constant
profile returned 19.400 m/s and 2,805 rpm. Added optional `Rubber.lossSpeed`,
halving normal rebound energy relative to constant restitution at this
normal approach speed. The fixture uses a conditional fit of 8.8 m/s and
0.47 tangential return. Native and Wasm results are 17.322 m/s and 5,818 rpm.
The remaining 619 rpm mismatch is explicit. The defaults are unchanged.

With the given magnitudes, only 20 of 64 planar sign combinations have
normal restitution in [0,1] and tangential gain in [0,2]. The thin-shell
impulse relation leaves at least 613 rpm discrepancy even with arbitrary
rubber tuning in this planar model. A 3° normal change moves that signed
residual from +613 to −57 rpm. This sensitivity is illustrative, not a
measured angle error. The case does not uniquely identify rubber properties.

Native, Wasm, CMake and release checks passed. Integrated headless Chromium
produced one serve, three strikes, four bounces and one point. Next, test
rapidly rotating rim strikes in arbitrary 3D coordinate frames.

### Cycle 11 · Arbitrarily oriented moving rim

Back-projected 8,192 known corner strikes under simultaneous translation
and 3D rotation. The old projection missed two impacts exactly at the
tick endpoint. Tightened the multiplier bracket and used safeguarded
Newton steps with bisection fallback. Both native and Wasm runs now miss
zero, with 1.55e-11 s maximum time error and 1.19e-9 maximum unit-normal
vector error. In paired local native runs the CPU user time fell from
0.210 to 0.098 seconds. Earlier tests, native smoke and release passed.

The isolated integrated build from cycle 9 passed native and Wasm engine
tests and the headless Chromium entry again. Space triggered the serve at
tick 121, paddle events at 216, 427 and 556 and a point at 621. Next,
exercise the contact path on merged game inputs and check replay consistency.

## Cross-target replay

Starting point 52e92fd includes the first paddle PR plus the shared clock,
ball, match and renderer. For a playable keyboard path at each stage an isolated
composition also includes architecture 48e0af8, engine 879b147, ball f211bfe,
biomechanics eafbaf2, controls 29147e0, opponent 89c5e1c and match c8f9f24.
The tests compare identical input bits across targets. The wider game's
simulation and rendering are outside the scope of the bitwise guarantee.

### Replay cycle 1 · Scalar lengths

A seeded corpus with 8,192 moving-paddle queries yielded 5,365 hits in both
native and Wasm builds, but 1,331 records differed in at least one output
bit. Replaced platform-specific hypot calls with explicit squared lengths
and sqrt in the contact path. Differences fell to 1,248. Hit counts stayed
equal. The shared reference team's synthetic crossing produced one hit at
1.0524055 ms and no duplicate event on either target. In the integrated
Chromium keyboard test the serve at 86 led to three contacts and a point
at 584. Next, isolate the remaining angular velocity discrepancies.

### Replay cycle 2 · Angular speed

The inverse tangent used by the quaternion step differed across targets.
Folded nonnegative arguments into the first octant, reduced the ratio
to at most tan(π/8) in magnitude, then evaluated the alternating series
through degree 45. Only 59 records still differed. The rotated rim suite
retained zero misses. In the Chromium keyboard test the serve at 77 led
to three contacts and a point at 575. Next, unify per-sample rotations.

### Replay cycle 3 · Pose interpolation

Reflected shortest-arc rotations to [0,π/4] for bounded sine and cosine
series. All 8,192 contact records now match byte for byte with
`bash native/paddle/tests/compare.sh`, including impulse and recoil.
Across 1,000,001 angular samples, maximum absolute differences from each
target's sine, cosine and inverse tangent were 2.22e-16. Integrated keyboard
serve 81 led to three contacts and point 579. Next, check the cost of
runtime divisions in the polynomial loops.

### Replay cycle 4 · Polynomial cost

After syncing cf14115, the runtime series loops took 0.11914 s median user
CPU time in seven local runs of the 8,192-case rotated rim test. Moved
constant divisions to compile time. Median time fell to 0.09342 s with
the same measured angular error, zero missed strikes and exact replay.
Merged QA's six serves, 48 lets and 48 points matched native and Wasm.
The merged desktop/mobile entry passed including pause and reset. With
engine e7eff58 and opponent 84634f1 added in an isolated build, all
2,400 frames matched across targets and Space produced a serve at 101,
three strikes and a point at 598. Next, resolve quaternion sign ties.

### Replay cycle 5 · Half-turn ambiguity

Two equivalent quaternion signs selected opposite paths at exactly 180°.
Of 180 intentionally extreme pose pairs, 179 gave different results.
Canonicalized the first nonzero component of the relative rotation axis
only at this tie. All 180 now agree, and the 8,192 full-field replays
remain identical. The ball-adapter, contact and merged QA suites passed
on both platforms. The merged branch's standalone runtime still uses
a calibration scene without the engine. Both desktop and mobile WebGL
entry tests passed there. The frontend suite passed 154 tests and skipped one.

In the same engine/opponent composition as cycle 4, 2,400 native and
Wasm frames agreed with 23 events, three points and zero measured
difference. Chromium keyboard serve 109 led to contacts at 204, 410 and
525 and point 606. For a seed-0 serve with power 0.55, a separate Wasm
sweep over swing ticks 385–405 and five power and five spin inputs saw
525 near-player contacts and 228 first subsequent events that were far-half
bounces among table, net and point events. This is a scripted stress case,
not a player success estimate. Next, exercise replay of curved flight
and impact ordering after a table bounce.

## Grip contact

These checks use the procedural match paddle in src/app/paddles.ts. Only
the wooden grip and its end band are modeled here. A visible hand may cover
part of that grip. No hand collider or hand response is assumed. Grip
contacts use the rim coefficients and report Surface::Handle, retaining
Kind::paddle and the existing event packet. The optional finite-mass model
still approximates the inertia of the head only.

For each of the first six cycles, tested an isolated gameplay build with
base cf14115, paddle 4bb2915 plus the work in that cycle, engine e7eff58,
opponent 84634f1, animation 98148d9, characters b2f6355 and broadcast
2d26989. Enabled the grip explicitly for the first three builds. On each
build, Chromium's Space input led to one serve, three paddle contacts, four
bounces and a point. The same scripted 525 swings from replay cycle 5
produced 525 near contacts and 228 first far-half bounces each time.
These scripted counts do not estimate player performance.

### Grip cycle 1 · Swept shaft

The blade missed all 64 shots through the center of the visible handle at
55 m/s. Added an optional twelve-sided shaft. Native and Wasm passed all
64 crossings with no immediate repeat. Browser serve 133 led to point 630.
A uniform shaft still deviated up to 1.308 mm from the tapered profile.
Next, measure contacts against the changing cross-section.

### Grip cycle 2 · Tapered sides

The twelve faces now taper from an 18 mm base radius to 13 mm at the
neck. Project onto the face planes, edges and caps to find the nearest
point. The same 64 shots showed at most 7.84e-13 m centerline position
error in native and Wasm. Browser serve 141 led to point 638. Next, check
the wider band near the butt.

### Grip cycle 3 · End band

Ignoring the thicker band delayed a normal strike by up to 10.966 µs.
Added the rendered 6 mm band as a second convex part and selected the
earliest impact. All twelve facet tests passed in native and Wasm with
at most 1.86e-12 s time error. Browser serve 141 led to point 639.
Next, profile the extra tests during ordinary face contact.

### Grip cycle 4 · Conservative rejection

With both grip components, the median of seven local native 30,000-shot
translation runs was 6,894 ns per call. Skipping components outside the
swept bounds, including rotation and flight curvature, reduced this to
2,090 ns. The grip now defaults on. Set Equipment.includeHandle to false
for an isolated blade, as in the analytic rim test. Browser serve 161
led to point 658. Next, check tighter bounds against rotating strikes.

### Grip cycle 5 · Rotation and first contact

The loose axis bounds still admitted unnecessary corner cases. Used
squared distance to the grip box and capped the search at the time of
any known earlier contact. Median translation cost fell to 376 ns per
call. Across 512 rotating strikes with both endpoints clear, no native
or Wasm strike was missed and worst time error was 1.55e-11 s. Browser
serve 153 led to point 650. Next, test overlapping components on restore.

### Grip cycle 6 · Restored overlap and mesh comparison

Five of 20 deliberately overlapping starts chose the wrong component,
leaving up to 22 mm of residual overlap. For centers inside the grip,
trace backward along relative motion to recover a contact. Prefer the
deeper correction among simultaneous closing contacts. All 20 cases
now separate to within 6.94e-18 m. This corrects the tested invalid
starts and does not attempt to reconstruct unknown history.

Run `node native/paddle/tests/mesh.mjs` on Node with TypeScript support
after installing the app dependencies. Across 1,024 oblique shots against
the 96 Three.js grip triangles, maximum timing and contact point errors
were 5.86e-11 s and 3.33e-9 m. The native/Wasm replay matched all 8,192
queries, with 5,513 hits. Browser serve 161 led to point 658. In a separate
isolated build with engine d27f091, opponent 84634f1 and the merged
cf14115 dependencies, 256 seeded matches recorded 17 grip contacts
among 8,602 paddle strikes. The native and Wasm totals agreed. Next,
reduce the cost of queries far from the paddle.

### Grip cycle 7 · Distant queries and game tick

Most flight queries missed but still constructed the full rotational
motion. Bound the entire assembly against the ball segment expanded by
a per-axis cubic deviation limit before evaluating either quaternion.
Median time over seven paired local native runs of 500,000 queries fell
from 239.4 to 45.2 ns per query. The fixture also covers 128 curved
entries with the initial tangent and both endpoints clear. No false
hits or missed entries on either target.

With the gameplay departments present, run
`bash native/paddle/tests/engine_grip.sh`. On engine 5026727, opponent
d25878e, match 08d2690 and app 1d85306 over the same base, 1,024
mirrored shots through engine::tick produced one paddle event each.
Maximum velocity difference from the direct curved sweep and residual
flight was 3.96e-7 m/s on both targets.

The integrated release matched 2,400 native and Wasm frames with 24 events
and three points. Chromium Space served at tick 81, paddle contacts at
176 and 381 led to a point at 605. Next, test grazing trajectories that
start at rest on a surface and return during the same tick.

## Shallow counter strokes

World Y is up. A topspin shot moving toward +Z has positive X spin.
After a return toward −Z, the same positive X component is backspin.
Some contacts reverse the angular velocity and others preserve it,
depending on the available friction impulse. The tests use specified
inputs to check the equations. None of these outputs measures a player's
spin or sets a target frequency for particular shots.

Each cycle also exercised the app with main 0b0176b and paddle d253b64
plus the work in that cycle, engine a7753ba, opponent 32eb579 and match
f37a6d7. In every cycle all 8,192 contact records matched across C++
and Wasm. The 2,400-frame game trace had 24 events, three points and
no measured target difference. Chromium used Space to serve.

### Counter cycle 1 · Normal projection

The contact point velocity included spin before projection onto the
normal. In 4,091 of 4,096 nearly tangential pairs the computed impulse
changed with spin even on a frictionless face. The largest relative
error was 1.4e-10 at these deliberately small closing speeds. This
is a numerical invariant, with no claim of perceptible shot error.
Now project the center velocity before adding the rotational term
to slip. No differences remained for the prescribed blade. Browser
serve 177 led to point 701. Next, test blade recoil.

### Counter cycle 2 · Recoiling blade

The free-blade path still projected the combined velocity. At a fixture
mass of 0.17 kg, 4,091 of 4,096 frictionless pairs still differed. Pass
the center normal velocity to the coupled solve and skip the tangential
solve if the material transmits no traction. All 8,192 pairs now agree.
The 4,096 finite-inertia energy, restitution and momentum cases passed.
Browser serve 161 led to point 685. Next, restore the default rim.

### Counter cycle 3 · Face identity

With normal rim friction restored, 128 of 8,192 face pairs no longer
had exact face weight and spin-independent frictionless response.
World-space projection could mix a trace of wood into a flat rubber
strike. Carry the local normal projection from the geometry calculation
and set the exact sign on the face fast path. All pairs pass, with zero
misses in the 8,192 rotating corner cases and zero wrong edge labels in
the 364 rim samples. Browser serve 161 led to point 685. Next, inspect
normal-only torque.

### Counter cycle 4 · Isolate torque

A cross product of the total impulse with the sphere radius generated
minute spurious spin in 4,104 of 8,192 zero-grip strikes. The peak was
3.01e-13 rad/s. Apply only the tangential component to ball spin, leaving
the entire impulse in translation and blade recoil. Unintended spin is
now exactly zero across the fixture. Browser serve 161 led to point 685.
Next, separate friction saturation from a sign change in shot direction.

### Counter cycle 5 · Friction limit and mirrored returns

An impulse vector alone did not record whether friction constrained
the requested transfer. Contact now reports normalImpulse in N s and
frictionLimited for both prescribed and finite-mass motion. These are
internal C++ values. The public game event stays unchanged.

The 15,000 mirrored counter cases cover both faces, five tilts, 0.05–12 m/s
normal closing, vertical cuts and brushes, and ±650 rad/s initial spin.
Of 12,000 nonzero initial spins, 610 reversed X sign and 11,390 retained
it. Friction limited 7,780 cases overall. The analytic comparison measured
maximum error of 9.66e-13 rad/s in spin and 4.86e-17 N s in normal impulse.
The largest mirrored spin residual was 5.68e-13 rad/s. Browser serve 161
led to point 685.

With the engine present, run `bash native/paddle/tests/engine_counter.sh`.
For 5,000 imposed poses 120 mm from the net at five heights, compare the
engine event and remaining flight against an independent thin-shell strike
at a known time. Native and Wasm produced one correct-face contact each
and zero spin sign errors. There were 240 X sign reversals. Following
the outgoing ball gave 1,412 net or tape contacts, 1,876 clearances and
1,712 short bounces. Maximum residuals were 8.38e-6 rad/s in spin,
3.74e-10 N s in normal impulse and 1.21e-7 m/s in velocity. The poses
isolate contact and do not test reach or service legality.

### Two contacts during one swing

Reproduced the [reference block case](../reference/exchange.md) in the
staged browser and replayed the three command packets on both targets.
At ticks 642 and 643 two front-face hits were 1.99164 ms apart. After
the first 0.007929 N s normal impulse, the ball separated at 1.314 m/s.
At the tick boundary there was 2.090 mm clearance with a 6.573 mm radial
offset from the blade axis. The two contact-point velocities differed
by 9.021 m/s. The second approach was 5.180 m/s with 0.025313 N s normal
impulse. The prescribed motion caught the ball again. A blanket cooldown
would suppress a distinct closing contact. Review the stroke target
transition before changing impact or scoring logic. With the newer
assembly above, this input ended the point at 515, before that exchange.
Initially tangent paths are tested in the next section.

### Shot timing diagnostic for the engine team

The later isolated assembly with these counter changes, the following
tangent fixes and match a05db6b used the regular keyboard commands.
In Chromium with a controlled clock, Space at 120 ms and one of U, J, K,
L or I at 1,720 ms reached the bridge at 29 and 413. Against this seed-0
serve, the incoming X spin one tick before the loop return was +107.36
rad/s. The return at 442 had −2.32 m/s Z velocity and +13.54 rad/s X
spin, retaining the sign. The same input timing with push gave +77.34
rad/s. These are tick samples, not impact-time measurements.

In a separate trace, tapped serve power was 0.28 × 0.76 on tick 29.
Set a single swing after ticks 388–450, inclusive, with zero movement
and aim. Multiply the five shot power profiles by 0.28, 0.64 or 1.00
and use their corresponding spin values. Native and Wasm matched at
the logged precision on all 945 inputs. The first table, net or point
event after a near strike was a far-half bounce in 127 cases. Of 189 loop
attempts, 132 made contact, 119 reversed X spin and none landed directly
on the far half. The sample includes deliberately mistimed strokes.

A separate local experiment on engine a7753ba added 0.020 to the near
player's pitch quaternion component before normalization and used 0.035
instead of 0.050 for its positive spin coefficient. The other player's
pose and both rubbers were unchanged. On the same grid, the count became
480, including 100 loops. This is a sensitivity test on a single serve.
The extension below tests that adjustment against
other seeds and movement.

A separate grid tested even seeds 2 through 16, near service power
0.2128, 0.50 or 0.76, movement X −0.4, 0 or +0.4 for ticks 341–380,
and 22 swing times after ticks 354–459 in five-tick increments. Power
was 0.64 times each profile. Native and Wasm agreed on the grouped counts.
Both versions made 3,687 contacts in 7,920 attempts. Far-half bounce
counts changed from 66 to 234, 351 to 231 and 259 to 44 respectively as
serve power rose. The aggregate fell from 676 to 509. The single-serve
improvement did not generalize. No change was made to the engine or
the default rubber coefficients. Next, test shallow tangent re-entry.

## Tangent returns

Tests for a ball initially touching the surface, with its relative normal
velocity at or near zero. Every cycle used the same isolated integrated
game as counter cycle 5, retaining the counter fixes. In each build
8,192 contact replays matched exactly
and 2,400 native and Wasm game frames agreed with 24 events and three
points. Chromium keyboard results below use Space to start a point.

### Return cycle 1 · Initial rest

All 512 curved strokes that began at rest on the front or back face or
the end band and then separated and returned were missed. For a fixed
support normal, check for separation where the quadratic and cubic
terms peak. Native and Wasm now catch all returns within 5.4e-11 s
without introducing any event on 512 clear controls. Serve 161 led
to point 685. Next, test tangential motion in tilted frames.

### Return cycle 2 · Tilted brushes

Of 2,048 posed brushes, 689 had a vanishingly small negative rate from
rounding and skipped the later return. Preserve the initial closing
threshold but allow a lift-off search for those cases too. Zero misses
or false events in the native and Wasm tests, maximum time error
2.34e-11 s. Serve 161 led to point 685. Next, change orientation in flight.

### Return cycle 3 · Rotation

A rotating face moving tangentially at the start missed 512 of 512
known re-entries. Used the second derivative of signed distance in
the blade frame with a bound on its third derivative. All 512 contacts
and 512 shortened controls classified correctly on both targets. Worst
time error was 6e-11 s. Serve 161 led to point 685. Next, shorten the arc.

### Return cycle 4 · Small rotations

Reducing the angle at return to 0.03–0.22 rad exposed 168 misses in
512 cases. The absolute third derivative bound lost the cancellation
in shallow swings. Kept the signed cubic coefficient, bounded the
fourth-order remainder and found a safe separating interval. All tests
in the group now classify correctly on both targets. Worst time
error was still 124 ns. Serve 161 led to point 685. Next, refine that
timing after confirming the crossing.

### Return cycle 5 · Shallow timing

The penetration threshold that rules out tangent touches delayed
very slow contacts. Added up to three safeguarded Newton steps for
confirmed impacts closing below 1 mm/s. Peak error fell to 0.109 ns
without extra events on either target. Serve 161 led to point 685.
Next, check the cost of tilted grazing queries.

### Return cycle 6 · Near-parallel rotation

Eight exact grazing shots with the spin axis nominally parallel to a
tilted face normal took 812 ms in a local native run. Tiny roundoff
triggered the full rotational acceleration bound. Weighting it by
the angular speed perpendicular to the support normal reduced the
same run to 0.439 ms. A fixture now includes ±100 nm offsets. All
24 cases passed on both targets, as did the sanitizer suite. Serve 161
led to point 685. Next, check narrow gaps between the net and a moving
blade during a short counter.

## Opposing surface support

A moving paddle can press the ball into a stationary net. In an isolated
integration test with the same engine and opponent as the counter cases,
242 of 28,800 poses exhausted the engine's 16-event budget. The events
alternated between blade and net. The initial ball center was 20.1 mm
from the net, speeds ranged from 0.5 to 40 m/s, and the remaining space
after accounting for a 40 mm ball was 0.25–6 mm before rotation. These are
synthetic stress cases. No rate of occurrence in normal play is inferred.

An opt-in `paddle::Support` helper is available in `paddle/support.hpp`.
The engine still owns event ordering and must adopt this explicitly.
Create one helper per residual-time loop, outside its pass loop.

1. After committing a surface prefix, pass the last accepted ball center
   and outward surface normal to `support.observe(centre,normal)`.
2. During selection, skip a candidate if `support.sustained(side,hit)`.
3. Following `paddle::apply`, call `support.settle(side,hit,ball)`.
   This applies a passive support reaction after the blade impulse.
   Preserve the actual blade event and integrate the remaining time.

The helper does not infer net geometry, change match rules, or impose a
time cooldown. It approximates compression with a positional tolerance.
The standalone pinch fixture compares the two paths with the ball solver.
The isolated engine build with the same call sequence also passed 2,400
native and Wasm frames, 24 events and three points in every support cycle.

### Support cycle 1 · Initial overlap

Apply a passive opposing normal reaction when a closing paddle would
place the ball inside the previous support. Treat continuing pressure
as sustained contact. Limit failures fell from 242 to 213 on both
targets. Browser serve 177 led to point 701. Next, check submicron gaps.

### Support cycle 2 · Small positive gaps

A sequence converged through gaps of 49, 5.1 and 0.45 nm before reaching
the pass limit. Replaced the exact zero-time requirement with a 1 µm
numerical envelope around the support. Seven failures remained on
each target. Browser serve 161 led to point 685. Next, examine tape hits.

### Support cycle 3 · Converging tape bounces

A tape sequence on the opposite end still needed more than 16 passes.
Track successive gap halvings for the same actor and aligned normal.
After two halvings the solver may settle within 50 µm. These tolerances
are numerical settings, not measured deformations. All 28,800 paths
completed on each target with at most 12 events. Browser serve 177 led
to point 701. Next, test balls moving beyond the previous net plane.

### Support cycle 4 · Release above tape

An infinite support plane applied 128 false constraints to balls moving
above the tape. Require the previous surface point still to be within
the sphere's contact envelope. Zero false constraints or suppressed
returns on all 128 cases. No failures in the full pinch suite. Browser
serve 161 led to point 685. Next, check separation from the support.

### Support cycle 5 · Outgoing motion

The held state still suppressed 256 separating responses and 256 new
strikes outside the original narrow envelope. Retain the activation
envelope and require a velocity into the support to suppress continued
pressure. Both counts dropped to zero and the other player's candidate
was always preserved. Browser serve 177 led to point 701. Next, test
caller-provided normal vectors of different lengths.

### Support cycle 6 · Stable support directions

Scaled normals missed 192 of 256 constraints. Normalize on observation
and reject zero or nonfinite data. The 256 cases now leave zero measured
normal velocity. All three invalid directions are rejected. In the final
28,800-case run both targets completed with at most 12 events per tick
and no positive energy residual relative to the work performed by the
paddle. Browser serve 161 led to point 685. The helper remains opt-in.
Next, verify with the integrated engine after adoption.

## Signed counter study

The optional C++ helpers in `native/paddle/counter.hpp` require the ball
solver. They use the existing contact law and equipment. The default game
does not call them. The survey uses the integrated game at e3cf237,
including its actual CPU, movement, stroke poses, ball and rules.

Run `bash native/paddle/tests/engine_placement.sh` with a C++17 compiler,
Emscripten and Node. The 360 service inputs match the reference survey.
A low contact means the event point is at or below 0.9325 m. Starting in cycle 3, tests also
rotate each predicted stroke by 180 degrees around Y to exercise the other
end of the table. The second end is a rigidly transformed test case.
Each cycle included release, 2,400 native/WASM replay frames with zero
reported peak difference, and an unmodified Chromium Space-to-point run.
The private controller trials below used separate builds.

### Placement cycle 1 · Project return spin in the ball's horizontal travel frame

Using only spin X and the sign of velocity Z misclassified 27 of 360 simulated returns. Project spin onto horizontal heading, transverse and vertical axes. 255 world X reversals and 78 sign changes in the travel frame. Peak error 1.42e-14 rad/s against vertical lift identity. Browser serve 177 led to point 702.
Next, measure direct landing at the true contact phase.

### Placement cycle 2 · Measure direct landing at the true contact phase

A real strike did not imply clearance or a legal bounce. Continue from impact through the remaining tick and find the first surface. 187 direct, 104 net first, no low direct returns. Peak centre difference 6.61e-12 m against engine continuation. Browser serve 161 led to point 686.
Next, sweep an elevation change about the actual face heading.

### Placement cycle 3 · Sweep an elevation change about the actual face heading

A world-axis rotation ignores yaw and face identity. Rotate both endpoint orientations around a horizontal axis transverse to the face. 360 mirrored poses agreed to 1.20e-13 rad/s. A fixed +0.08 rad helped 1 of 24 low contacts. Browser serve 161 led to point 685.
Next, screen real blade pitches for direct half-table landings.

### Placement cycle 4 · Screen real blade pitches for direct half-table landings

One opening angle could not correct both short and long misses. Try signed elevations with a fresh closing face hit and a 5 cm table inset. 360 feasible poses including all 24 low. 77 still had incorrect spin signs. Browser serve 177 led to point 701.
Next, select vertical brush using signed spin and physical traction.

### Placement cycle 5 · Select vertical brush using signed spin and physical traction

Four of 24 low candidates and 77 overall gave the wrong spin. Search vertical blade speeds anchored to predicted impact and require signed transfer. 62 brush changes. All 360 reached 10 rad/s in the requested direction. Browser serve 145 led to point 669.
Next, reject counter poses vulnerable to a small angular error.

### Placement cycle 6 · Reject counter poses vulnerable to a small angular error

86 candidates failed at one or both 0.01 rad perturbations. Resweep at the two perturbed angles and enforce sign and landing. 360 feasible including 82 brush changes. All 720 perturbed flights passed. Browser serve 161 led to point 686.
Next, shape counter adjustments across a committed stroke.

### Placement cycle 7 · Shape counter adjustments across a committed stroke

One-tick pose replacement would add up to 52.8 rad/s. Ease wrist orientation and brush around the planned impact. Peak added angular rate 6.539 rad/s and vertical speed change 1.0 m/s on the grid. Browser serve 177 led to point 701.
Next, screen obvious misses before exact placement evaluation.

### Placement cycle 8 · Screen obvious misses before exact placement evaluation

Detailed landing checks cost a median 253–266 µs on local WASM. Add optional coarse rejection with exact verification of all accepted trials. Identical choices on 360. Median 212–240 µs across three runs. Tail improvement unproven. Browser serve 173 led to point 697.
Next, validate a complete forecast path before stroke commitment.

### Placement cycle 9 · Validate a complete forecast path before stroke commitment

A single-tick solution ignored early collisions and motion limits. Resweep the approach and check the complete adjustment against a caller speed limit. Both ends accepted the 18th-tick case and rejected an early hit and speed violations. Staged game landed 355 of 360. Browser serve 161 led to point 685.
Next, handle a clear table bounce during early stroke preparation.

### Placement cycle 10 · Handle a clear table bounce during early stroke preparation

A table bounce during the approach rejected four deep low counters. Accept isolated table bounces only beyond conservative blade reach. Both sides accepted distant bounces and rejected ambiguous ones. Staged game landed 359 of 360. Browser serve 177 led to point 702.
Next, separate brush preparation from the initial reach.

### Placement cycle 11 · Separate brush preparation from the initial reach

One deep forecast required 8.647 m/s on the sixth tick. Delay the vertical brush independently from wrist opening. Staged game landed 360 of 360 at an unchanged 8.5 m/s cap. Three plans still fell back under the speed constraint. Browser serve 161 led to point 685.
Next, reject invalid forecast inputs before collision prediction.

### Placement cycle 12 · Reject invalid forecast inputs before collision prediction

12 of 16 corrupt early or late rotations escaped validation. Check every forecast pose and the initial ball before predicting. All 16 degenerate or NaN quaternions rejected plus eight non-finite centres. Browser serve 161 led to point 687.
Next, compare per-shot decisions and physical outcomes across native and WASM.

### Placement cycle 13 · Compare per-shot decisions and physical outcomes across native and WASM

Aggregate counts could hide platform-specific changes to individual shots. Compare candidate choices and actual tick results per actor using the same two half-steps as the game. 720 decisions aligned. Zero location or impulse difference. Peak spin difference 1.42e-14 rad/s. Browser serve 177 led to point 703.
Next, fit vertical preparation within available stroke speed.

### Placement cycle 14 · Fit vertical preparation within available stroke speed

43 of 2,000 additional forecasts exceeded the speed cap with a fixed brush ramp. Fit an alternate smooth duration while keeping both impact poses and the 8.5 m/s cap. Staged 2,000-seed grid improved from 1,981 to 2,000 landings and 39 to zero sign errors. Two sign errors remained on the original 360. Browser serve 161 led to point 686.
Next, bound planned adjustments to the caller's available motion.

### Placement cycle 15 · Bound planned adjustments to the caller's available motion

The planner offered a full correction even when the caller had less motion available. Accept explicit upper limits for face elevation and added brush speed. 312 of 360 feasible at 0.08 rad and 0.5 m/s, 95 with both locked and 360 at full range. Browser serve 145 led to point 671.
Next, replay analog service inputs through the native and WASM receiver.

### Placement cycle 16 · Replay analog service inputs through the native and WASM receiver

Only discrete keyboard commands could be reproduced from the public fixture. Add deterministic analog inputs and measure the original command sign. 4,000 mirrored records matched on pose decisions, landing and impulse. Peak spin difference 1.42e-14 rad/s. Browser serve 161 led to point 686.
Next, verify with the integrating controller after adoption.

### How the engine and AI can use the result

1. At swing commitment, forecast a base stroke at the game's fixed step.
   Supply the starting pose followed by one pose per tick, with at least
   12 ticks of preparation and recovery around the contact tick. Apply
   existing movement, reach and skill constraints in the forecast.
2. Call `planCounter(startBall, path, actor, goal, maxSpeed)` once. Actor 0
   aims toward negative Z and actor 1 toward positive Z. A missing result
   means keep the original stroke. A plan is advisory. Preserve its motion
   and contact tick in the rollback state only if adopting it.
3. Call `plan.sample(basePose, tickOffset)` on each original forecast pose.
   Do not feed the adjusted pose back into the base motion. Enforce the
   live reach, speed and stroke limits and let ordinary collision decide the
   result. Do not assign the preview's outgoing ball to the game. The
   lower-level `counter` studies a single tick without validating the whole
   swing. Neither helper reads future player input.
4. `spinFrame` reports transverse topspin from horizontal travel. Positive
   top contributes downward lift, side is world Y, and axial is along the
   horizontal heading. A vertical flight has no reliable horizontal heading.
   `CounterGoal::signedTop` sets a signed threshold in rad/s. Zero leaves
   spin unconstrained. The 10 rad/s threshold, 5 cm inset, two perturbations
   of 0.01 rad and movement ranges are exploratory parameters. They are
   neither calibrated human limits nor difficulty presets.

The search considers elevations in alternating 0.02 rad steps up to 0.24
rad and vertical speed changes of 0.5 m/s up to 2 m/s in the requested
direction. It stops at the first qualifying face hit. A rim or grip impact,
an earlier competing event or inadequate room can rule out a plan. Net and
tape first contacts fall outside the direct-landing objective even when a
later bounce would be legal. A two-second forecast ignores future player
contacts. Optional coarse screening can discard feasible angles and defaults
off. No estimate bypasses exact evaluation. Two sampled perturbations do
not prove stability over the entire angular interval.

### Controller experiments outside this branch

A local engine copy projected the unadjusted 33-tick far-side stroke using
the current stance at commitment. It stored only the adjustment, base pose
and contact tick, then reapplied live reach and the 8.5 m/s limit. The
ball solver and AI commands were unchanged. Native and WASM replays used
the same inputs. This separates achievable transfer from decision quality.

The reference sweep originally had 188 of 360 far-half landings, including
one after a net touch. Of 24 low contacts, 20 landed on the receiver's own
half and four missed. The baseline had 84 spin signs opposed to the swing
command, measured on the packet immediately after the receiving tick.

With coarse screening and full motion available, the local controller
landed all 360. Two returns still had the opposite sign when plans were
infeasible. The short and deep keyboard serves led to backspin of
26.99 rad/s and topspin of 13.37 rad/s respectively. With the tighter
0.08 rad and 0.5 m/s budget it landed 312 and recorded 33 opposite signs.
These are placement experiments, not proposed win rates.

An additional 2,000 analog trials used separate even seeds 16 through
4014 and the same power law. Uniform disk aim up to 0.88, continuous
charge and spin replaced the discrete grid. The original engine landed
1,314 with 310 opposite signs. The full adjustment landed 2,000 with
zero opposite signs in this set. A perfect result here would make a poor
difficulty policy. The CPU owner should preserve errors in anticipation,
choice and execution. The extra sample and controller integration are
private controller experiments. Run the public fixture with
`bash native/paddle/tests/engine_placement.sh --analog` to replay the
additional inputs and mirrored pose tests on the current engine. The
fixture measures first surface, which excludes post-net landings and
subsequent blade contacts.

## Sustained contact on eight held-out league seeds

These fixtures are numerical gameplay states restored from the failing ticks of a prior AI league on a079f7d with 5e761b6, e78884f and 2ffe2fc. Club seeds were 117, 133, 175, 176 and 95, advanced 159 and 173, elite 39. Controller changes can move the matches away from these trajectories. Test the recorded inputs directly as well as replaying the seeds.

Each round used a separate build of integrated main 956c56e with the support calls enabled. The release keyboard route ran in Chromium from Space to point. Replay matched across 2,400 frames and 8,192 paddle queries on native and WebAssembly for each round.

|Round|Observed|Change|Result|Keyboard serve to point ticks|Next check|
|---|---|---|---|---|---|
|P1|Four of eight original ticks exhausted the earlier support loop|Detect repeated gap reductions greater than one third|All eight completed. 360/3,528 neighboring trials still exceeded budget|193 to 714|Investigate late returns|
|P2|Near-equilibrium contacts consumed 16 passes|Permit 0.20 mm only after three repeated contractions|360 to 10 unresolved trials|177 to 701|Inspect remaining gap ratios|
|P3|Some gaps shrank more slowly at shallow approach|Accept reductions greater than one quarter with the same actor and support normal|10 to 2 unresolved trials|161 to 681|Trace support motion|
|P4|A rolling contact moved away from its original support point|Track the finite playing surface and release on positive-time impacts|2 to 0 unresolved trials, peak 15 events|161 to 683|Account for height change|
|P5|428 of 512 low-speed overlaps gained potential energy|Require sufficient normal energy to project and measure distance to the finite table|No energy gains or suppressed later contacts, zero excess penetration on the grid|161 to 683|Reserve scoring events|
|P6|19 trials used more than 13 of 16 event slots|Sweep 24 parameter sets and use 0.25 mm after three contractions|Peak 13 physical events, leaving three slots for scoring|161 to 682|Validate event adapters|
|P7|The numerical replay did not audit emitted contacts or whole matches|Run ball and paddle event adapters plus eight seeded engine matches on native and WASM|Eight complete matches in both builds. Staged engine accepted 8/8 original ticks, main accepted 0/8|161 to 680|Check final state and order|
|P8|A tick could succeed after losing its residual time or event order|Compare all emitted event fields and final position, velocity and spin to 1e-8|Staged engine matched 3,528/3,528, current main matched 124/3,528|161 to 680|Test airborne release|
|P9|An airborne hit left an earlier pin active in 256 cases|Release the pin before evaluating each accepted blade response|Zero stale pins, lost contacts or changes to tangential motion|161 to 680|Bound stale height corrections|
|P10|512 deep overlaps could be lifted by an old top contact|Bound top corrections, allowing only the measured normal displacement of a time-zero blade recovery|Zero excessive, off-table or lost contacts. Corrected four seed 175 regressions and 256 false recoveries, peak separation error 5.2e-18 m|161 to 680|Enable strict checks when integrated|
The final boundary change took three trials. A symmetric depth limit restored four stalls on seed 175. Using the displacement from blade recovery cleared those stalls but initially misclassified 256 positive-time contacts. Reporting only the time-zero normal displacement fixed that and retained the correct depth even for centres starting inside the blade. All three builds reached a point from a keyboard serve at ticks 161 to 680, 161 to 681 and 161 to 680 respectively. The final 28,800 opposed blade and net cases had zero failures with support and 242 without.

### Engine integration for sustained contacts

One local `paddle::Support support{}` per call to `engine::contacts`. Include `paddle/support.hpp` with the paddle adapter. In the per-side sweep, skip a candidate only if `support.sustained(side, hit)` is true. Preserve the original ordering of all other candidates.

Save the event count before the accepted surface prefix. On successful `ball::step`, use only the last **committed** contact. For the current one-event-per-surface adapter this is `surfaces.contacts[appended - 1]` with `0 < appended <= surfaces.count`. Use `support.observeTable(last.centre, last.normal, ball::halfWidth, ball::halfLength)` for a table and `support.observe(last.centre, last.normal)` otherwise. Do not observe the rest of the speculative flight.

Retain the umpire approach sample and emit the selected blade event exactly once. Immediately after `paddle::apply`, call `support.settle(actor, earliest, end.ball)`. Advance elapsed time by the contact time and continue the existing loop. A pin does not end the tick. The helper neither emits events nor advances time.

Run `bash native/paddle/tests/engine_pressure.sh` for native and WebAssembly coverage. By default the fixture enforces physical and event constraints on the supported replay, runs eight complete engine matches and reports direct engine agreement. Pass `--require-live` to additionally fail on any direct engine mismatch. On main 956c56e the controller completes all eight matches over 606,092 ticks, while the raw engine rejects all eight original inputs. The opt-in wiring in a separate build matched all eight inputs and all 3,528 perturbations on both targets. This wiring remains an engine-owner change.

The grid varies both start and end blade height by up to 1 mm and the vertical speed by up to 0.20 m/s. Acceptance requires completion within one 240 Hz tick, at most 13 physical events, no more than 10 nm residual penetration into the finite playing surface and at most 1 nJ energy gain after subtracting prescribed blade work. The overlap and contraction envelopes are numerical policies. They do not measure rubber deformation.

## Table edges under repeated pressure

The small pressure grid checks the eight stalled inputs and 3,528 variations. Tripling both ranges to ±3 mm and ±0.60 m/s at the original spacing exposed 338 unfinished ticks and 1,169 other packets with fewer than three scoring slots on fd6fb2f. This is a synthetic stress test. It does not establish a failure rate in real matches.

Each step below exercised native and WASM plus a staged support-enabled release of 956c56e in Chromium. All seven keyboard points completed. Each release matched 2,400 parity frames and the separate 8,192 paddle queries. First four iterations compared the numerical traces. From W5 the strict engine check also compared emitted events and the residual ball in both builds.

|Round|Observed|Change|Result|Serve to point ticks|Next check|
|---|---|---|---|---|---|
|W1|Uneven contractions made the old ratio check reset|Track uninterrupted reductions and their total drop on the tabletop|1,507 to 331 budget violations, including 191 incomplete ticks|161 to 680|Inspect rounding at the rim|
|W2|All 191 remaining stalls occurred near a moving rim contact on seed 175|Follow the nearest point and its radial normal along the finite rectangle|No incomplete ticks, 123 packets above 13 physical events|161 to 680|Check loss of normal speed|
|W3|On shallow returns the gap could rise slightly while normal speed kept falling|Track four successive normal speed losses greater than 10 percent|123 to 78 packets above 13 physical events|177 to 700|Compare slow-contact tolerances|
|W4|Several slow returns still left too little capacity for scoring|Compare ten gap tolerances and allow 0.35 mm after repeated slowing below 1.8 m/s|78 to 11 packets above 13 events, all on seed 175|161 to 680|Inspect remaining edge cases|
|W5|A sharp contraction at the rim produced a second sequence against the top|Permit the same envelope on the rim after two strong decreases totaling over 60 percent|All 29,768 complete, peak 13 events, strict native and WASM agreement|161 to 683|Challenge stale rim constraints|
|W6|A previous rim witness could lift 512 deep and 512 reversed centres|Check direction and bound recovery by the actual displacement of the ball|Zero false constraints, 512 tangential responses preserved to 1.09e-14|161 to 684|Validate the supplied normal|
|W7|512 stale rim normals inconsistent with the reported position were accepted|Validate horizontal offset from the nearest table point against the observed normal|Zero stale observations accepted, 29,768 cases within budget|161 to 681|Recheck combined controller builds|

Reproduce with `bash native/paddle/tests/engine_pressure.sh --wide`. Add `--require-live` to require the engine to use compatible support handling. The seven-step test never advances time past a contact to avoid a failure. Positive-time impacts remain eligible for a normal blade response. Numerical tolerances depend on a repeated loss of clearance or normal speed at a compatible support. They are engineering limits for this integrator, without a claim of measured material behavior.

The additional `support_rim` test checks four edges at 128 approach angles each, including inconsistent prior observations, over-deep correction, reversal through the rim, and preservation of tangential velocity and spin. The 28,800 earlier opposed-net cases also remain within limits.

### W8 · Check player-end symmetry

Swap sides, including the correct world half-turn of each paddle quaternion and ball spin. Four of 29,768 cases produced different event counts at opposite ends on the earlier build, three after the updated ball solver. One extra strike appeared 12.5 picoseconds after settling. Extend the zero-time test solely on a held curved edge, requiring the same actor and opposed response within both 0.1 ns and 1 nm of the pinned ball centre. All other later hits remain eligible. The keyboard route served at tick 161 and reached a point at 684. Both builds returned zero mismatched counts or event order on the rotated grid, peak position difference 1.18e-10 m, velocity 3.36e-8 m/s and spin 6.02e-7 rad/s. Next compare to the engine implementation using its accepted surface interval.

### W9 · Verify the committed interval against the shared engine

The expected support previously came from the speculative sweep, whose rim normal can differ from a shorter segment. Independently advance the committed interval and check the number of emitted events and the final position against the ball adapter. Use only the last committed normal. An interval with no response consumes its flight time without creating a contact.

On 8c8f392c the original engine still lacks the support calls. The separate build with published core 2b597c1e and AI b93b8bf7 passed `bash native/paddle/tests/engine_pressure.sh --wide --require-live` on native and WASM. It matched the eight original inputs and all 29,768 pairs in both directions, including ordered event metadata, speed, position, and residual velocity and spin, with a maximum of 13 physical events. All eight full matches also completed. No peer files are changed here.

With core 2f948831 and AI 3ec2936, the release keyboard route served at tick 177 and reached a point at 727, with zero parity error on 2,400 frames. The QA bridge replay completed eight matches over 905,540 ticks and 9,885 events with zero native/WASM difference. Next recheck strict agreement on main when the engine calls are merged.
