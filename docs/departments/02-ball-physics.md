# Ball dynamics

## Calling from the engine

Include `ball/ball.hpp` using the build's `native` include directory. Call
`tt::ball::step(snapshot, events)` exactly once per active tick, or split the
tick around paddle contacts with `tt::ball::step(ball, tick, events, seconds)`
where 0 < seconds <= tt::Dt. A false return signals invalid duration, too many
impacts, invalid state or event overflow. Failure preserves both inputs. The caller owns
floor handling, rule decisions and the tick counter.

Table and net events append to the caller's buffer with world-space centre
at impact, incoming speed, and side of impact (0 for near, 1 for far).
For prediction or replay use `tt::ball::advance(ball, model, seconds)` on a
copy. Its result includes sub-tick offsets, surface normals and incoming and
outgoing velocities. No random, global or mutable clock state is involved.

## Air model for fast shots

The current [flight solver](../../native/ball/flight.hpp) evaluates drag and
Magnus lift at each RK4 stage. The fit uses [Sakai et al., J2340102 (2016),
Tables 1 and 2](https://www.jstage.jst.go.jp/article/jsmemecj/2016/0/2016_J2340102/_pdf#page=4).
The measurements were made with a Nittaku 3-Star Premium ball in free flight.
The table below uses the authors' front-camera means and standard deviations
from the rows for their own study. The old and fitted columns are simulations.
These comparisons use the calibration data itself.

| Reynolds number | Spin ratio | Quantity | Reported mean ± SD | Old | Fitted |
| ---: | ---: | --- | ---: | ---: | ---: |
| 40,000 | 0 | Cd | 0.421 ± 0.008 | 0.470 | 0.420 |
| 40,000 | 1 | Cd | 0.419 ± 0.009 | 0.470 | 0.420 |
| 40,000 | 1 | Cl | 0.322 ± 0.010 | 0.33282 | 0.32284 |
| 90,000 | 0.48 | Cd | 0.354 ± 0.017 | 0.470 | 0.35072 |
| 90,000 | 0.50 | Cd | 0.324 ± 0.012 | 0.470 | 0.32311 |
| 90,000 | 0.50 | Cl | −0.005 ± 0.018 | 0.240 | 0.00055 |

**Provisional assumptions.** Use Re = 2R |v| / ν with ν = 1.5 × 10⁻⁵ m²/s.
For the game's diameter that places the two test speeds at 15 and 33.75 m/s.
The backspin measurements are applied as local coefficients to either spin
direction and to tilted axes using S = R |ω × v| / |v|². An axial component
makes no instantaneous contribution. As the flight curves, the transverse
component changes. The small negative lift in the table is consistent with
zero. The model keeps lift in the direction of ω × v.

The transition widths, depths and interpolation are engineering choices.
The separate troughs follow the trend in the study's figures 7 and 8.
Clamped cubic ramps leave the earlier model unchanged up to Re 30,000,
blend in the low- and high-spin adjustments by 40,000 and deepen the
troughs up to 90,000. Above that, the last profile is held. Beyond S = 1
the correction factors stay fixed and the original lift saturation continues.
The fit has no independent validation for other ball surfaces, axes or
extrapolated speeds. The earlier air density and spin decay remain provisional.
Decay of 0.082/s retains 95.983% of spin in 0.5 s without contact.

For custom models and the offline review tool, `drag` now sets the upper
coefficient. The fitted factors only reduce it and the bounded lift, preserving
the acceleration limits used by the collision solver and plane bounds.

### Reproducing the flight checks

Run `npm test -- native/ball/tests/aerodynamics.test.mjs` with a C++17 compiler.
With the SDK activated the test also runs the fixture under Emscripten.
It recovers coefficients from acceleration, checks the side-camera drag
measurements, tests 2,211 speed and spin combinations and compares 240
oblique flights with 32 subdivisions per tick.

The five planar endpoints in `aerodynamics.cpp` are numerical references.
To recompute them, use forward speed u, upward speed w, speed V = hypot(u,w)
and positive topspin Ω. Integrate positions with (u,w) and use
K = ρA / (2m), S = RΩ / V and the fitted dimensionless coefficients.

```text
du/dt = K V ( Cl w − Cd u)
dw/dt = K V (−Cl u − Cd w) − g
dΩ/dt = −0.082 Ω
```

An independent DOP853 run used relative tolerance 1e−13, absolute tolerance
1e−14 and a maximum step of 0.25 ms. Start 3 m above the floor with no
vertical speed and Ω = S u / R. Sample at 20/240 s without contact.
The largest position residual against the 240 Hz solver was 2.79 × 10⁻⁸ m.
This measures numerical agreement only.

For the [annotated counter-loop](../reference/calibration.md), retain the
hypothetical 1.65 m launch depth, downward elevation and pure topspin of the
existing test. The source angle convention and spin axes remain unknown.
Minimizing tape separation across |z| ≤ R gives a simulated threshold of
1.371267 m, previously 1.375799 m. From 1.40 m, the net-plane clearance
changes from 25.689 to 30.172 mm. Six of 56 hypotheses still land first
on the opposite court. At 80 ms, ten of 15 simulated air models now fit
the synthetic broadside track within one pixel, previously nine. The
candidate count at 240 ms stays at two. The historical cycles below
describe the model versions available at the time.

## Cycle 1 · trajectory, contacts and calibration

The blank baseline had no solver. Implemented RK4 at up to 1/480 s per
substep, aerodynamic drag, bounded lift and exponential spin decay. The
finite rectangles include rounded sphere contact at rims and corners.
A substep distance minimum brackets even a crossing with both endpoints
clear. After the impulse the remaining time is simulated. Thin-shell
inertia couples tangential impulse into rotation, capped by Coulomb friction.

Geometry and drop target follow [ITTF Statutes 2026, §§2.1–2.3](https://db.ittf.com/sites/default/files/public/2026-02/2026_Statutes_v1_consolidated_clean.pdf#page=39).
Use a 40 mm diameter, 2.7 g ball over a 2.74 × 1.525 m top at 0.76 m.
The net rises 0.1525 m and extends that distance outside each sideline.
Let k = density × area × drag / (2 × mass). For quadratic vertical drag,
the restitution needed to rebound 0.23 m from a 0.30 m drop satisfies
e² = expm1(2k × 0.23) / −expm1(−2k × 0.30). Heights measure bottom clearance.

Air density, drag, friction, spin decay, net and tape response are model
assumptions. Lift uses a smooth saturation with transverse spin. It omits
the high-speed lift dip reported by [Miyazaki et al.](https://doi.org/10.1088/1361-6404/aa51ea).
Spin decay of 0.082/s gives a 4% loss in 0.5 s, consistent with the historical
[3–5% range](https://www.ittfeducation.com/wp-content/uploads/resources/199208031%20-%20Schiltz%20-%20Reflections.pdf#page=4).
No footage calibration is claimed.

Run from repository root with assertions enabled.

```sh
mkdir -p build
g++ -std=c++17 -O2 -ffp-contract=off -Inative native/ball/src/ball.cpp native/ball/tests/physics.cpp -o build/physics
build/physics
em++ -std=c++17 -O2 -UNDEBUG -ffp-contract=off -Inative native/ball/src/ball.cpp native/ball/tests/physics.cpp -o build/physics.cjs
node build/physics.cjs
```

GCC 14.2 and Emscripten 4.0.23 both yielded 0.22998093 m at sampled apex
(tolerance 0.00005 m), and the 75-tick rally ended at
(0.129755347, 0.904435633, −1.582776815) m after one far bounce.
Analytic vacuum, spin directions, rim, tape, around-net, 60 m/s net and
70 m/s table cases passed. Native studio and npm run release built on
103eb86. The app presently displays only startup information. Next, test
settling and simultaneous contacts and verify gameplay once wired.

## Cycle 2 · resting contact

In the first build a stationary ball exhausted the eight-impact limit on
all 240 ticks of one second. A 10-second drop exhausted 1,321 ticks. A
normal rebound below 0.03 m/s now transitions to support on horizontal
contacts. Sustained support cancels downward velocity with a friction-limited
impulse while permitting rolling, lift and departure from an edge. GCC and
Wasm passed 2,400 ticks at rest on table and tape with no events, 44 real
bounces in the 10-second drop with no exhaustion, and a rolling departure
over the end. The sampled first apex and rally endpoint were unchanged.
Next, quantify and eliminate false rim results for very fast near-tangencies.

## Cycle 3 · timing precision and cost

An offline 200,000-case edge search with 64 interior samples per reported
miss found no missed penetrations over 10 nm. The measurable problem was
cost. Even linear net hits ran a full root bisection followed by a redundant
closest-approach search while moving away. Added a gravity and aerodynamic force
bound for separating trajectories and safeguarded Newton iterations with
bisection fallback. For 200,000 vacuum 60 m/s net crossings the median of
three GCC -O3 trials on the same host fell from 3.437 to 1.168 s. Worst
time error against the analytic crossing fell from 1.54e-12 to 2.17e-19 s.
The permanent 2,048-case regression measured 3.253e-19 s on GCC and Wasm.
The edge search still found zero misses. Next, validate transactional failure
behavior and engine callback compatibility.

## Cycle 4 · transactional engine entry

A simultaneous net/table shot with one event slot left returned false but
mutated the position and count (15 → 16). A NaN velocity also passed.
The engine-facing step now validates before committing, preflights capacity
and leaves both state and events untouched on failure. A noexcept
`tt::ball::system` callback skips non-rally phases. The regression preserved
the full starting state and count 15, then accepted both events with two
slots and rejected NaN. Repeated with GCC and Emscripten after correcting
a C++17 constexpr portability error.

Linked `native/ball/tests/engine.cpp` with the two native engine source
files from department 01 at 17e0000, using `Systems::contact`. Both GCC
and Wasm saw one far-side table impact at tick 60 in 75 calls to
`advance_tick`. This fixture exercises the callback explicitly. The app
still needs engine orchestration. Next, measure sensitivity of high-speed
bounces and calibrate the response across impact speeds.

## Cycle 5 · service, smash and drive calibration

The constant-coefficient model missed the eight post-bounce velocity
components of the four [Inaba et al. (2017) plastic-ball simulation cases](https://pmc.ncbi.nlm.nih.gov/articles/PMC5304273/)
by 2.523 km/h RMS. The contact model now uses their plastic-ball friction
slope converted from km/h, projecting slip onto travel and bounding it
at ±14 m/s. Above 2.38 m/s normal speed the table loses an additional
0.00235 of restitution per squared m/s of excess, capped at 7 m/s excess.
This bounded curve fits the cited drive and smash values while preserving
the low-speed drop target. It is an engineering fit, not an independent
validation. The largest residual is 0.447 km/h in vertical serve velocity.

GCC, Node Wasm and headless Chromium Wasm all measured 0.199140 km/h RMS,
0.22998093 m sampled drop apex, and a 75-tick endpoint of
(0.121959118, 0.905039325, −1.555282558) m. The native callback fixture
and an isolated Wasm run through engine::step with engine c7a117e gave
one far-side contact at tick 60. Native build and npm run release passed.
Chromium loaded the baseline app, confirmed the 240 Hz export and ran a
separately compiled physics fixture. The baseline does not yet expose a
playable rally. Next, quantify collision-prediction errors around edge
contacts and evaluate calibration uncertainty when tracking data exists.

## Cycle 6 · oblique net stability and integration

Spin held the ball against the mesh and repeated sub-millimetre impacts
aborted 212 of 25,000 eight-tick corner trials. Extending support to the
flat mesh still left two tape failures among 5,000 longer 100-tick shots.
The support projection now follows the nearest point of a finite surface.
A small separating velocity is removed only under inward acceleration.
The two sweeps then had zero aborted trajectories. Two reduced cases and
their mirrors aborted 4/4 before this change and 0/4 after it in the
native regression. Emscripten also passed all four.

An isolated combined build used architecture f2385f6, engine 7359e64,
paddle 8ac7375, biomech b5911dd, AI 4252015 and match c0eea4b. Native
engine tests passed, including rollback. Release Wasm matched 1,201
packets across repeats. With 0.55 power and neutral spin the serve trace
was release 1, strike 96, bounces 125 and 248, floor and point 408.
All 605 scripted near-side serves on an 11 power × 11 spin × 5 aim
grid hit both courts in order without a stalled tick. At power 0.5 and
central aim, interpolated bottom clearance over the tape spanned 0.161–
0.267 m across spin commands. These are simulation outputs, pending a
comparison with real serving technique. The architecture Chromium entry
check passed at 960 × 540 and 390 × 844 with WebGL2. Next, verify whether
time and position uncertainty can distinguish candidate trajectories.

## Cycle 7 · endpoint consistency

Reintegrating from the start of a tick up to its first reported impact
missed 10,818 of 16,552 isolated hits in a native sweep. Worst velocity
discontinuity was 45.99 m/s. The root can finish marginally outside the
surface. Accept up to 1 pm of residual gap on closing endpoints, below
the 1 nm separation used after contact. The sweep then missed zero
and worst disagreement was 8.09e-10 m/s.

The fixed regression checks 1,024 table and tape shots just before, at and
after the reported timestamp. GCC and Wasm passed, each measuring a worst
velocity difference of 2.894e-11 m/s. The cycle 6 integrated build retained
its 1,201 matched packets, 605 clean scripted serves and identical test-serve
contact ticks. Chromium WebGL2 again passed desktop and mobile entry checks.
Linear interpolation at the rally fixture's impact missed by 5.245 mm.
Next, sample candidate trajectories at observation timestamps and avoid
fitting interpolated points across discontinuities.

## Cycle 8 · sampled trajectories and backhand hypotheses

`ball/trajectory.hpp` adds a forward-only, horizon-bounded sampler. Create
`tt::ball::Trajectory(start, horizonTicks)` from a post-tick ball and call
`sample(seconds, output)` for nondecreasing times. Re-seed at the next
external contact. Intermediate samples use a disposable state, so missing
observations do not perturb later full ticks. The cycle 7 interpolation
error of 5.245 mm fell to 9.4e-14 m against the simulated contact centre.
Dense and sparse sampling produced identical common tick positions.

One anonymized backhand has reported incoming and outgoing speed, angle
and rotation magnitudes of 5.2 m/s, 17.3°, 3,605 rpm and 17.33 m/s, 8.9°,
6,437 rpm respectively. These are supplied annotations, not independently
measured values. The encoded montage includes replay, so its playback
cadence cannot establish contact duration. The two 25 fps broadcasts give
40 ms between frames and do not resolve exact spin.

The new fixture checks the incoming Magnus direction and sweeps outgoing
elevation and spin signs from both ends. The assumed launch is centred,
1.65 m from the net at 1.0–1.6 m height in 0.1 m increments, with transverse
spin only. Six of 56 trials made first contact on the opposite court within
0.5 s. Those launches had downward elevation, topspin and heights of
1.4–1.6 m. Their lowest bottom clearance at the net plane was 0.025689 m.
GCC, Node and Chromium Wasm agreed. These outcomes depend on assumed
geometry and do not establish the source angle convention, actual contact
height or spin axis. Next, examine launch measurement sensitivity near the
net threshold without assigning false precision to the annotations.

## Cycle 9 · clearance sensitivity

The 0.10 m launch-height grid could not resolve the local net threshold.
Added `tt::ball::predictFirst(state, horizonTicks)`, which integrates a
copy and returns a contact with elapsed seconds, no contact before the
horizon or floor, or numerical failure. The sampler and prediction entry
points now reject nonfinite states. A bracketed search in 1.20–1.55 m
for the descending topspin hypothesis found the local launch-height
threshold for a clean far bounce at 1.3758 m for 1.65 m initial depth.

Tested the corners of a hypothetical last-digit rounding box (±0.005 m/s,
±0.05° and ±0.5 rpm) and independently changed launch depth.

| Depth perturbation | Sampled lower and upper clearance thresholds |
| --- | --- |
| 0 | 1.3742–1.3774 m |
| ±0.03 m | 1.3625–1.3894 m |
| ±0.10 m | 1.3358–1.4178 m |

These are sensitivity scenarios, not confidence limits. Geometry dominates
display rounding in this setup. Source depth and angle convention are
unresolved. Avoid fitting coefficients from this launch alone.
GCC, ASan/UBSan and Node Wasm tests passed.

Isolated peer integration used architecture 09a1d75, engine 01166a0,
controls 0dfea3a, paddle 8a59597, movement 1201df6, AI b71a4e4 and match
5fd4213. Native tests completed 16 matches, 48 games and 551 points over
355,146 ticks. The 2,400-tick native/Wasm trace had 25 events, three points
and zero peak difference. All 801 out-of-order replay packets agreed.
Desktop and mobile Chromium entry tests passed. A real Space press started
a serve at tick 161, followed by contacts at 256, 285, 408, 467, 545, 596
and 660 and one point at 660. Next, check integration convergence and
energy conservation across realistic spin and speed ranges.

## Cycle 10 · split convergence and energy

A 20,000-shot near-net sweep found one disagreement in event count
between the 240 Hz tick and 16 subdivisions. The net/table/net sequence
sometimes generated a fourth event. A tiny residual interval after the
last impact ended within the numerical separation gap, which let spin
accelerate the ball into the mesh twice. Remove the rebound bias when
the solver enters sustained contact and tolerate floating-point noise
during projection.

On repeating the sweep there were 19,639 shots with contacts, zero count
mismatches, no exhaustion and no mechanical energy gain above 1e-9 J.
The worst position difference with 16 subdivisions was 4.332 µm. A
permanent reproducer failed on the previous build. It now produces
exactly three ordered contacts on all eight power-of-two subdivisions
from 1 to 128, with peak difference 2.192 µm and no energy gain above
1e-11 J. GCC and Wasm passed.

Repeated the cycle 9 combined build. The 16-match native series ended
after 355,146 ticks. Native/Wasm comparison again gave zero peak difference
on 2,400 ticks, 801 shuffled replay packets matched, both Chromium layouts
passed and Space produced a serve at 141 and point at 640. Next, assess
how much a fitted air model can be distinguished at broadcast cadence
using the same launch and camera across competing hypotheses.

# Reference timing and camera checks

These are offline diagnostics, outside the production source glob. Timing
windows use the aggregate review reported by department 22 at f4153aa.
No original video or automatic blob detection is used as ground truth.

## Timing 1 · receiver-plane crossing

The first-contact predictor stopped at table impact. Measuring the later
arrival at a nominal receiver by the first full tick introduces up to
4.17 ms of one-sided rounding. Added `calibration::track` in
`ball/calibration/pass.hpp`. It requires one clean opposite-court bounce,
then solves the crossing of an off-table depth plane inside the final tick.
A crossing says nothing about the position or reach of a real paddle.
Both GCC and Node Wasm measured under 1e-12 s peak error over 200 analytic
vacuum returns in both directions. Net, missed court, floor and expired
horizon returned separate outcomes. Next, test whether consecutive intervals
actually admit a single shared set of contact times.

```sh
mkdir -p build
g++ -std=c++17 -O2 -ffp-contract=off -Inative native/ball/tests/calibration.cpp -o build/calibration
build/calibration
em++ -std=c++17 -O2 -UNDEBUG -ffp-contract=off -Inative native/ball/tests/calibration.cpp -o build/calibration.cjs
node build/calibration.cjs
```

## Timing 2 · shared stroke windows

The anonymous 25 fps window has local frame brackets 12–14, 29–31,
39–42 and 51–54 for successive visible strokes. Independent intervals
allow 0.60, 0.32 and 0.36 s in sequence. But the first duration forces
the second stroke to frame 29 and the second duration requires frame 31.

Added `calibration::align` to intersect the four constraints on a single
start time. Of 210 triples with integer frame spacings that independently
fit each pair of observations, only 108 admit a common start. GCC and
Wasm matched the earliest and latest starts from brute-force enumeration.
The midpoint spacings 0.68, 0.42, 0.48 s allow first-stroke times in
[0.48, 0.56] s. Next, construct simulated three-leg sequences that also
share their physical contact positions.

## Timing 3 · feasible connected returns

Independently resetting every leg to 1.05 m would teleport the ball.
`calibration::simulate` now carries the simulated centre from one leg
into the next and applies a prescribed outbound velocity and spin at the
receiver plane. These assumed impulses are outside the paddle solver.

For each depth, a local search considered longitudinal speed 5–20 m/s
by 1, vertical speed −1.25–3.50 m/s by 0.25 and transverse spin −400 to
800 rad/s by 100 relative to the direction of travel. It selected the
clean return closest in time to each successive midpoint, requiring
receiver height 0.85–1.25 m. X was held at zero. The selected numeric
cases are in `tests/returns.hpp`.

| Assumed depth at each end | Maximum deviation from midpoint | Shared start interval |
| --- | --- | --- |
| 1.60 m | 0.978 ms | 0.4800–0.5590 s |
| 1.80 m | 1.473 ms | 0.4815–0.5600 s |
| 2.00 m | 1.675 ms | 0.4817–0.5600 s |

Native and Wasm both accepted the three distinct simulated series and
rejected a miss and a late final stroke. The midpoint errors measure
fit to assumed summary targets. They do not imply millisecond accuracy
in 40 ms source frames. A physically reachable racket pose is unverified.
Next, measure which hypotheses a calibrated camera can distinguish.

## Timing 4 · projection and ambiguous observations

Timing alone could not discriminate between three returned-shot scenarios.
Added an offline comparison in `ball/calibration/observations.hpp`. It
uses the centred perspective model and column-major world transform from
the reference camera contract. Use manually reviewed pixel centres, one
radial error bound per sample and actual elapsed seconds since launch.
Omit missing samples. A camera cut or new strike requires another segment.

The prototype accepted all six invalid camera cases. The updated check
rejects all six, including a reflected basis. After npm ci, compare with
Three.js itself using the following commands.

```sh
g++ -std=c++17 -O2 -Inative native/ball/tests/project.cpp -o build/ball-project
node native/ball/tests/projection.mjs
```

The check measured 1.18e-13 px or less across 144 projections. The C++ and
Wasm fixtures tested a synthetic 640 × 360 broadside camera, 22° field of
view, 25 fps, 1 px radial tolerance, fixed launch and 15 combinations of
drag and lift slope. Across the first six observations the numbers of
consistent candidates were 15, 9, 5, 2, 2, 2. This is a resolution test
using a virtual ball. No captured positions are asserted.

Synced through cf14115. It still used static calibration without the
engine, so an isolated combined build added engine e7eff58 and AI 84634f1.
Desktop and mobile Chromium entry passed. Space served at tick 161, the
first two bounces came at 284 and 408 and the point ended at 694. Native
and Wasm agreed on 2,400 ticks, 23 events and three points. Next, compare
projected trajectories against the actual release packet after a paddle hit.

## Timing 5 · game packets and shifted samples

Synthetic tracks did not test the C++/Wasm state layout or game clock.
Added a numeric comparison command and a release test. The test starts
from the public packet on the actual service strike, projects each later
published centre through Three.js and stops before the next external
intervention. It checks the native prediction through both table contacts.

```sh
g++ -std=c++17 -O2 -ffp-contract=off -Inative native/ball/calibration/evaluate.cpp -o build/ball-evaluate
npm run release
node native/ball/tests/release.mjs
```

The release test requires the integrated match feature, including the
engine, match and paddle adapters. The cycle 4 integration candidate
passed 601 position checks across three serves at different powers,
depth aims and spins. The largest reprojection difference was 1.18e-13 px.
Subsampling at the nearest ticks to 25 fps and keeping those tick times
worked. Shifting observations by 40 ms increased the maximum residual
to 15.67–19.60 px, failing all three 1 px comparisons as intended.

To compare one reviewed segment, pipe whitespace-separated numbers to
`build/ball-evaluate` in this order.

1. Width and height in pixels, vertical field of view in degrees and
   the 16 entries of the Three.js world matrix in column-major order.
2. World centre in metres, velocity in m/s and angular velocity in rad/s
   as three XYZ triples, followed by drag and lift slope (0.47 and 0.60
   by default in the game).
3. One or more groups of elapsed seconds, horizontal pixel coordinate,
   vertical pixel coordinate and positive radial tolerance in pixels.
   Times must increase within 0–3 seconds. Use the original raster with
   a top-left origin and one stationary camera. Restart on a paddle hit.

The JSON result reports how many samples were compared, whether all fit,
the peak pixel error and the maximum error divided by the corresponding
tolerance. An invalid input returns exit code 2. A mismatch is a valid
comparison. No observation names, paths or source frames are required.
Next, bound unknown launch time with a single offset shared by the track.

## Timing 6 · unknown release offset

A uniform 12 ms timing error put the true model outside the 1 px bound
on all three release serves. The evaluator now accepts a strictly increasing
list of candidate time shifts in milliseconds as arguments after
`--offset-ms`. Every sample receives the same shift. For example, with
a private numeric input, run

```sh
build/ball-evaluate --offset-ms -20 -15 -10 -5 0 5 10 15 20 < "$PRIVATE/track.txt"
```

The result lists all passing offsets in `within_ms` and counts offsets
outside the prediction horizon separately in `out_of_range`. The result
is a sampled set. It does not assert uniqueness or continuous bounds.

In the integrated release test, omitted one sample per serve and shifted
all remaining samples by +12 ms. A −20 to +20 ms grid in 1 ms steps
retained −12, −11 and −10 ms on each serve. Earlier offsets would place
the first sample before the launch, so were out of range. Applying +12 ms
only to the second half instead gave no common offset for any serve.
The native, Wasm and 144-point Three.js projection suites also passed.
Next, test the analysis under alternative camera poses with the same
visible table framing.

## Timing 7 · effective camera field and framing ambiguity

Using the nominal field of view with a zoomed perspective camera
misprojected the ball by up to 26.90 px on a release serve. Added
`cameraParameters(camera, width, height)` to `calibration/camera.mjs`.
It exports the effective angle and current world transform and rejects
mismatched aspect, tiled views and film offsets. The C++ evaluator still
requires a rigid camera, a centred image and square pixels.

Compared 432 projections across three poses and zooms 0.8, 1 and 1.25.
Peak error was 1.54e-13 px or less. Integrated serves at these zooms
matched all 601 native/Wasm projected positions below 1.14e-13 px.
A separate comparison used the three poses from the reference framing
audit. They all meet the same approximate table bounds. Treating the
22° hypothesis as the virtual source, the 15° and 30° poses still missed
the ball by up to 1.85 and 2.10 px respectively on the neutral serve.
Do not attribute such residuals to drag before checking the camera.
Next, compare trajectories through the app's actual display path.

## Timing 8 · displayed centre and stale state

The release fixture projects packet positions instead of observing the
mesh submitted by the app. Added a headless Chromium check using the
Three.js scene observation hook and the existing QA packet observer.
During a keyboard serve the check reads the Match ball world transform
at render completion and projects the latest authoritative XYZ through
the same camera in C++. The previous submitted position projected under
that camera is a deliberate stale-frame comparison.

With the cycle 4 peers, 28 active submissions from tick 147 to 579 had
zero world-centre difference and a peak projection difference below
8.1e-14 px. The stale comparison differed by up to 38.46 px. These are
geometry checks. They cannot establish visibility, motion blur or pixel
contrast after postprocessing. The current app uses a post-tick centre.
If it adopts interpolation, the comparison must use its display time.

Run after building the integrated game and `build/ball-project`. Set
`CHROME` to the browser path if it differs from /usr/bin/chromium.

```sh
npm ci --prefix tests/qa
node native/ball/tests/scene.mjs
```

Next, compare the error introduced by tick-quantized samples against
the uncertainty of the 25 fps observation times.

## Timing 9 · actual presentation time

Rounding 25 Hz to the nearest release tick and then labelling those positions
at exact 40 ms intervals introduced 0.728, 1.008 and 0.519 px peak errors.
One crossed the fixture's one-pixel threshold without any physics change.

Use the Python 3 standard library adapter for a single reviewed, unedited
real-time flight. Supply CSV from `tools/reference/analyze.py --frames`
and the JSON output of `tools/reference/calibrate.py`. Keep all local
inputs outside the repository.

```sh
python3 native/ball/calibration/review.py pose.json review.json < frames.csv | build/ball-evaluate
```

The review JSON fields are `clock` ("real-time"), `launch_frame` (zero-based
decoded index), three world triples `position_m`, `velocity_m_s` and
`spin_rad_s`, coefficients `drag` and `lift_slope`, and `observations`
(ordered arrays of frame index, u, v, radial error bound in px). Omit
unseen centres, keep the full scan. Use the common offset search if
launch is between frames. Do not apply this to slow-motion replays.

The adapter differences rational timestamps before floating-point
conversion. It rejects missing scan rows and cut candidates even in an
occlusion. A scan cannot certify continuity or playback rate by itself.
The release test replays synthetic CSV with variable frame intervals,
a timestamp epoch above 2^53 and one omitted centre per flight. All 61
visible centres fit with peak error below 1.03e-13 px. Changing the cut
flag on the omitted frame, removing that scan row, or declaring a replay
rejected each track. These are synthetic timing checks only.

Next, inspect solver continuity when contact changes between adjacent ticks.

## Contact 1 · rolling off a finite surface

A sweep of 10,000 initially supported shots near a sideline compared
one tick against 16 smaller calls. The peak speed-vector difference
reached 0.13188 m/s. Support was skipped for an entire substep when
the endpoint lay beyond the edge. Now split at the last instant on
the flat face. The same sweep peaked at 0.00648 m/s or less. Five event
counts still differed for near-zero normal velocities.

A deterministic fixture crosses each edge at 64 phases. With drag and
friction disabled and 10 m/s travel, free fall starts when the centre
crosses that edge. GCC and Wasm measured peak vertical velocity error
4.58e-15 m/s against the analytical solution. Tested in the integrated
candidate (main cf14115 plus engine e7eff58 and AI 84634f1). All 2,400
native/Wasm ticks matched exactly, three serve tracks passed and a
Chromium Space serve led to a point at tick 686.

Next, examine the remaining discrepancy when sliding changes to rolling.

## Contact 2 · slip reversal

In a high-spin roll the coarse support impulse used the slip direction
after drag had reversed it. Against 1,024 equal subdivisions the
velocity error was 0.00747 m/s and spin error was 0.5751 rad/s.
Use the normal load, tangential acceleration and spin decay to identify
rapid changes relative to the current slip. Limit such support advances
to 1/64 tick. Both test builds now measure 0.0002452 m/s and
0.01888 rad/s on the same seed, with no net energy gain.

A local 30,000-step GCC timing sample averaged 20.8 microseconds per
deliberately difficult transition and 0.375 microseconds for free flight
(previously 0.534 and 0.381 respectively). These host timings give the
cost of the refinement, not a browser budget. The integrated candidate
still matched 2,400 native and Wasm ticks exactly. All three release
tracks passed and Space led to a point at tick 653.

Next, account for brief lift-off and re-contact within a single substep.

## Contact 3 · same-step return

A separating ball starting exactly against the net reported its next
impact at 2,083 microseconds. Sampling in smaller intervals put it at
560 microseconds. Another shot briefly lifted from the table under
backspin and returned before crossing the rim, with no event on the
coarse path. Require inward or neutral acceleration for support and
keep the separating start at the lower end of the search interval.

A repeat of 30,000 near-contact states found no event count differences
against 16 splits, down from six. The two reproductions return once at
559.84 and 618.14 microseconds. Across 1–256 subdivisions the worst
timing difference was below 0.61 ns on GCC and Wasm. These are numerical
edge cases, not claims about sub-micrometre real surface behaviour.
The integrated release passed the three serve tracks, 2,400 ticks of
parity and the Chromium serve-to-point check (tick 586).

Next, measure spurious energy loss while sliding off a curved rim.

## Contact 4 · curved support energy

At a frictionless edge the previous projection raised the ball onto the
rim without accounting for the potential energy of that displacement.
At 0.2 m/s this added 0.0009815 J/kg. Balance the potential change and
removed normal kinetic energy along the turning tangent, before applying
friction. Keep the along-rim component intact and bound the correction
by the normal impulse.

The regression runs 48 trajectories across sidelines, end lines and
the top of the net in both directions with no drag or friction. The
largest specific energy drift on GCC and Wasm was 6.43e-15 J/kg or
less. No repeated contact pulses occurred. Three integrated serve
tracks and 2,400 native/Wasm ticks still matched. The keyboard serve
completed a point at tick 636.

Next, independently check the departing horizontal speed at the rim
against the zero-normal-force condition.

## Contact 5 · departure speed

A correct energy balance alone still left a 0.0001411 m/s peak error
in the departing horizontal component across the 48 edge and cord
shots. At loss of support the normal force reaches zero. In a frictionless
cross section, equating gravity's normal component with centripetal
acceleration and using energy conservation gives
`cos(theta) = (2 + u^2/(gR))/3`. Above the critical starting speed
`sqrt(gR)`, departure is immediate.

Refine only curved support intervals to at most 1/32 tick. Against this
independent solution the peak speed error fell to 2.851e-7 m/s on GCC
and Wasm. Peak energy drift stayed below 1.45e-11 J/kg. The integrated
release kept zero parity error, passed three serve tracks and reached a
point at tick 656 via Chromium keyboard input.

Next, resolve a stress-test failure for simultaneous net and table
pressure before submission. Sliding friction from one support can press
the ball into the other, generating spurious contact pulses.

## Contact 6 · simultaneous mesh and table pressure

In 4,096 deterministic states with an initially supported ball or
an arrival below 0.03 m/s, the previous solver exhausted 2,212 of
8,192 runs. Supporting friction on one surface drove the ball through
the other or briefly lifted it into a series of false impacts.

Replace sequential pressure corrections at the seam with a joint
iteration. Each face reacts to the current load from the other.
Replace each old impulse instead of accumulating it again. Carry
the tangential acceleration into the sweep, and settle both axes
when an impact into an existing support leaves both normal speeds
below the settling threshold. No event storage or ABI change.

GCC and Wasm completed all 8,192 runs with no extra events, penetration
over 10 nm or energy growth over 1e-10 J. A tick versus 16 splits gave
a peak velocity difference of 0.001654 m/s or less. A separate local
15,000-seed sweep no longer exhausted, but seven counts differed.

Retested main cf14115 with the newer engine eb70eca and AI d25878e in
an isolated build. Native and Wasm matched all 2,400 ticks, 24 events
and three points. All three projected serve tracks passed. The browser
completed a keyboard point at tick 687. Next, inspect those seven count
differences across other split sizes.

## Contact 7 · changes of support

A separate 15,000-seed stress sample exposed seven event count
differences against 16 subdivisions. Refine intervals when both normal
speeds are low and the ball is within a settling tick of both faces.
An independent comparison at 31 subdivisions revealed a 1.3e-23 m/s
velocity residual on release being counted as a net hit. Reuse the
support normal tolerance at zero-time contact.

The stress sample now has zero count differences against 31 subdivisions,
no exhaustion and peak speed-vector difference below 0.000447 m/s.
The committed 4,096-state fixture at 31 splits measured 0.00011001 m/s
and no count differences on native and Wasm. Added a release reproduction
at 1, 7, 16, 31, 61 and 128 subdivisions. The updated gameplay peers from
cycle 6 passed 2,400 ticks with no parity difference, three serve traces
and a Space-to-point sequence ending at tick 702. A native engine run
also completed 16 matches (547 points, 353,081 ticks).

Next, retest against the latest merged paddle, presentation and movement
code before submission.

## Receive 1 · physical shortness

The depth of a first bounce and the service command alone do not tell
the receiver whether a ball will carry past the end line. Added an
offline continuation from the packet after the receiver bounce. A
double bounce requires a second unopposed table contact on that half.
A net hit, reversal, side exit and long flight are separate outcomes.
A paddle in the same packet invalidates that post-bounce sample.

Tested with the assembled main 0b0176b, contact changes 5022c20, engine
a7753ba and opponent 32eb579. From the public Wasm bridge, seed 0, first
tick serve, vary both aim axes from −1 to 1 by 0.5, power 0 to 1 by 0.2
and spin −1 to 1 by 1/3. All 1,050 reached the receiver half and carried
long. There were 1,049 receiver contacts and 504 subsequent opposite-half
landings. In the subset commanded at aimZ ≥ 0.5, all 420 reached a blade,
139 returned to the opposite half and none would bounce twice on the
receiving half. A separate native integration found the same counts.

This measures an input grid, not a frequency estimate. It provides no
sample of true double-bounce serves from these commands. A counterexample
fixture in vacuum with 1.4 m/s upward and 2.5 m/s outward velocity from
0.45 m depth bounced again at 1.163801349 m after 0.285520540 s on
both halves. Doubling outward speed carried long. GCC and Wasm agreed.

```sh
g++ -O2 -std=c++17 -ffp-contract=off -Inative native/ball/tests/serve.cpp -o build/serve && build/serve
g++ -O2 -std=c++17 -ffp-contract=off -Inative native/ball/calibration/carry.cpp -o build/ball-carry
g++ -O2 -std=c++17 -ffp-contract=off -Inative native/ball/tests/strike.cpp native/paddle/src/paddle.cpp -o build/ball-strike
node native/ball/tests/serves.mjs
```

The Node check needs a release build with all five engine features.
Next, recover sub-tick crossings and separate low balls from shallow ones.

## Receive 2 · continuous end-line height

The tick after crossing can be as much as 4.167 ms late. Use a
bracketed crossing before the next surface, sampling the original state
without moving the prediction clock. Distances refer to ball centres.
The low group uses end-line height below 0.9325 m, the minimum centre
height over a bare net. This is a diagnostic group, not a rule about
contact height. A ball already over the line has no crossing sample.

Both vacuum directions agreed with the analytical crossing within
1e-11 s and 1e-10 m. Integrated main and peers from Receive 1 gave
1,049 measurable end-line crossings and one already past. Rounding
to the subsequent tick changed nine low-group assignments. Median
absolute height error was 1.074 mm and maximum 7.235 mm. The two
serve bounces were 475–558.33 ms apart in published ticks with a
median of 516.67 ms. Physical intervals can differ by up to one tick.
The 10th, median and 90th percentiles of crossing height were
0.9344, 1.0051 and 1.0474 m. All 99 low cases reached a blade,
including 18 with aimZ ≥ 0.5. None landed on the other half.
Next, bound possible net-plane height directly from the measured
outgoing state and inspect the cause of failures.

## Receive 3 · net-plane feasibility

The outcome alone cannot distinguish insufficient elevation from poor
placement. Added `planeBounds` in `calibration/bounds.hpp`, independent
of the RK4 integrator. From a post-blade state, assume uninterrupted
flight towards z = 0 with centre above the playing surface. Energy bounds
speed by V since drag dissipates energy and lift is perpendicular. Write
a for the maximum scalar drag rate and M for the upper lift acceleration
from both the spin slope and saturation. Integrate the forward acceleration
inequality `f' >= -a f - M` while its solution stays positive. If a
crossing cannot be bracketed, withhold the result.

Subtract the launch chord from the vertical motion. The residual starts
at rest. For slope s the residual forcing lies between
`-g ± M sqrt(1+s²)` with scalar drag in [0,a]. The integrated response
to unit acceleration with constant drag a is
`(a t + exp(-a t) - 1)/a²`. Bound each side using the appropriate drag
extreme and time endpoint. An upper bound below the required crossing
height rules out a clean over-net trajectory. A lower bound above it
does not establish cord clearance before the centre reaches the plane.
When the upper bound is below table height it contradicts the assumed
uninterrupted above-table path. It is not a predicted position below
the table. Allow around-post paths unless lateral extent is also bounded.

GCC and Wasm enclosed 216 vacuum solutions and 176 above-table airborne
crossings from a finer 7,680 Hz trace. On the integrated 1,050-shot
sample, the first outcomes after 1,049 return contacts were 255 net,
92 own half, 494 opposite half and 208 other. Ten more reached the
target after a net touch. The two counts answer different questions.
Of 1,048 bounded launches, 161 failed the height condition and 123
of those were also bounded within net width. In the 18 low cases with
aimZ ≥ 0.5, upward speed was 0.266–0.456 m/s. All hit their own half.
The upper clearance bound was at least 231.99 mm below the threshold
in all 18, with 15 conclusively within the span under this first lateral
test. Next, tighten the lateral comparison and bound the required
launch elevation without fitting the material coefficients.

## Receive 4 · required launch elevation

The previous lateral bound discarded whether a shot was heading back
toward the middle. Keep the sign of lateral velocity, bound its damped
travel time between the maximum-drag integral at earliest arrival and
the latest arrival time, then extend both endpoints by the maximum
lateral lift displacement. All 161 upper-height failures in this sample
are now bounded within net width, including all 18 low, shorter-command
replies. No clean first target touch violated the upper bound.

For the same starting point, speed, lateral velocity and spin magnitude,
consider any upward y/z launch slope between zero and s. Its residual
downward forcing is at least `g - M sqrt(1+s²)`. While this remains
positive, bound the minimum drop using maximum drag and the earliest
arrival over all those slopes. If the resulting highest possible chord
minus that drop is below 0.9325 m, all such slopes fail. The binary
search caps this necessary condition at 45°. It does not assert a
sufficient trajectory or feasible paddle motion.

On the 18 cases, actual post-tick y/z angles were 2.586–4.329°,
while the necessary lower bounds were 12.867–13.291° (upward speed
1.328–1.381 m/s versus actual 0.266–0.456 m/s). This explains why
extra reach alone cannot recover these sampled outgoing states.
The vacuum slope formula matched all 216 fixtures within 3e-9 and
the 176 fine-step crossings remained enclosed on native and Wasm.
Next, compare the lower bounds with actual simulated first contacts
under fixed-speed elevation changes and coefficient uncertainty.

## Receive 5 · landing feasibility and ambiguity

The necessary angle bound leaves a gap before the ball clears the cord
and lands. For each of the 18 low shorter-command replies, vary only the
post-tick y/z elevation over 0–45° in 0.25° steps, keeping speed, lateral
velocity, starting position and spin fixed. Count only a first physical
impact with the opposite table. Report the number of contiguous sampled
runs to avoid implying all values between endpoints are feasible.

All 18 had a nominal first success between 17° and 18.25°, compared with
the 12.87–13.29° necessary lower bounds. Requiring that same shot to
work at four additional combinations of drag 0.44 or 0.50 and lift
slope 0.50 or 0.70 raised the range to 17.25–18.5°. Each case had one
sampled run under both tests. Some reached the 45° search limit. No
continuous interval between samples or beyond the limit is certified.
The perturbations are sensitivity checks, not confidence intervals.
The native and Wasm synthetic control first landed at 19.75° with
102 nominal samples and 100 common across all five models.

For engine and opponent integration, inspect outgoing blade velocity,
face angle and readiness on these commands. The numerical intervention
preserves energy but does not model the paddle movement required.
It provides no basis for changing drag globally or forcing a trajectory.
The group had no genuinely double-bouncing serves. Next, test independent
legal short-service launch examples, ball interception windows and
sensitivity to measurement time before proposing an impact target.

## Receive 6 · short-service interception

No live grid serve supplied a double bounce. Added three synthetic
post-strike states with a server bounce, net clearance and two receiver
bounces. Their nominal receiver-side apices remain below 0.9325 m even
after an interpolation-error allowance. These fixtures test the flight
sequence only. They say nothing about service toss legality.

The paddle module represents an extruded ellipse. Even with arbitrary
rotation, the distance from ball centre to paddle centre at contact
cannot exceed `0.020 + hypot(0.079,0.006)` m for default equipment.
Bound speed from energy and subtract the maximum possible longitudinal
drag and lift impulse to obtain a positive lower travel speed. If this
fails, withhold the result. Otherwise the last bounce depth plus the
centre-distance bound limits the deepest possible paddle position.
Dividing the remaining reachable distance by the lower speed bounds
the time window from above.

GCC and Wasm matched the analytical vacuum window within 1e-10 s.
Three inputs × two ends × five air settings produced 30 double bounces
and all 30 excluded a paddle held at or beyond 1.35 m from the net.
The nominal last bounces were 1.1142–1.1208 m deep, bounding centre
depth at 1.2134–1.2201 m. At a 1.10 m paddle depth limit the nominal
time windows were at most 70.68–78.11 ms, compared with 311–337 ms
between the post-bounce packet and second receiver bounce.

```sh
g++ -O2 -std=c++17 -ffp-contract=off -Inative native/ball/tests/short.cpp native/paddle/src/paddle.cpp -o build/ball-short
build/ball-short
```

The prior 1,050-serve release grid and five-model launch comparison
still passed. A planned stroke target can differ from the achieved
paddle pose during follow-through. Next, compare these bounds against
the actual paddle sweep and measured blade-centre paths in the game.

## Receive 7 · orientation and collision time

The unrestricted geometric estimate gave a window of up to 78.11 ms
at 1.10 m. The blade's widest dimension cannot point down the table
while the face is parallel to the net. Given a lower bound on the
absolute face-normal Z component, maximize the projection of the
extruded disc over allowed orientations. With no orientation data
the previous unrestricted bound still applies.

Compared 30 flights × 31 depths (1.05–1.35 m by 1 cm) × three static
blade tilts (0°, 20°, 45°) through the paddle department's cubic sweep.
The entire blade was above the tabletop. The bound excluded 1,646
of 2,790 trials instead of 1,236. All 1,114 detected contacts fell
inside the tighter bounds. With the flat face at 1.10 m, the six
nominal contacts occurred 19.939–23.163 ms before the second receiver
bounce and the upper window bound was 30.387 ms or less. Both GCC
and Emscripten agreed. Rechecked the integrated 1,050-shot grid.
A stationary interception is not a successful return. Next, reconstruct
the moving blade collision within actual game packets.

## Receive 8 · actual paddle motion

The reported return state belongs to the end of the contact tick.
To recover the collision itself, copy the prior ball and receiver pose
before the bridge overwrites the packet, then pair them with the new
receiver pose. Use only single-event return ticks. Recreate the engine's
uninterrupted cubic segment and intersect it with the moving paddle.
Check the impact point and speed against the public event. Integrate the
remaining time and compare position, velocity and spin with the packet.

The native reconstruction matched all five comparisons exactly on
1,049 Wasm contacts. The elapsed time between contact and publication
was 0.0734–1.6635 ms, median 0.1050 ms. In the 18 low shorter-command
cases, blade centres were 1.402–1.534 m deep. Upward surface speed was
0.32536–0.32544 m/s, forward speed 2.29625–2.29641 m/s and the upward
normal component 0.0210–0.0419. The ball left at 0.267–0.457 m/s
vertically. Its forward travel before publication was under 0.807 mm.
These achieved poses describe the sampled long flights only.

One contact in the full set had surface velocity directed away from
the table. Next, isolate that case, distinguish a receding blade from
an attempted return and recompute launch bounds at the physical hit.

## Receive 9 · flight after a blade event

Tick spacing alone shifted the apparent flight time by up to 4.0615 ms.
Predict the next physical surface from the end of the remaining contact
tick, then measure from actual impact. First surface type and published
tick matched all 841 observed surface events. The largest centre error
was 3.54e-13 m or less. The 18 low cases hit their own half 145.21–174.70
ms after contact, median 154.26 ms. Their initial y/z launch angles were
2.595–4.338°. The analytical lower bounds changed to 12.869–13.294°.
The sampled successful elevation ranges in Receive 5 were unchanged.

Count receding surface motion and outward replies explicitly. With
seed 0, aim (-0.5, -1), power 1 and spin -1 the receiving contact at
tick 274 had longitudinal surface speed -7.7437 m/s. The ball departed
at -11.1538 m/s along Z. This was the only return in that direction.
It is excluded from forward-flight bounds. Next, check sensitivity to
the approach phase and separate low placement losses from long misses.

## Receive 10 · surface translation

The fixed-speed elevation test kept spin fixed. A change in real blade
motion also changes spin. Replayed 18 low shorter-command contacts with
0–5 m/s added vertical translation in increments of 0.25 m/s. Offset
the two blade endpoints so the centre at impact stays fixed, leaving
rotation unchanged. Sweep again and count only matched contacts within
10 ns and 0.1 micrometre of the original point.

All 378 contact sweeps met those constraints. For each input the first
sample with an opposite-table first bounce under all five air settings
had upward surface speed between 4.325 and 4.826 m/s. Spin magnitude
increased by 91.64–121.96 rad/s. The engine at a7753ba prescribes
a vertical target slope of 0.65 + 1.8 × command spin, at most 2.45 m/s
before reach, rate limiting and rotation. The two speeds are related
but not interchangeable. The intervention changes only one tick and
does not show that a player can generate this motion. Next, assess
face rotation with a smaller translation using the same contact times.

## Receive 11 · blade orientation and translation

Rotate the far blade about the world X axis through the ball centre at
contact. Translate its endpoints so the prescribed centre at impact
moves with that rotation. Preserve the measured angular motion up to
the same rotation. Recompute the sweep and require agreement in time
and ball centre. Unlike the vertical-only probe, a rotation moves the
material contact point. Require swept separation above or behind the
table using the blade projection and a full-step rotation margin.

Sampled 0–18° opening in 1° increments at 0, 1 and 2 m/s added upward
translation. In each set 331/342 trials retained the contact and proved
table clearance. Unresolved trials do not count as landings. On the
18 selected replies, the first eligible opposite-table landings across
all five air settings required an extra 11–13° at unchanged translation,
8–9° at +1 m/s, and 5–6° at +2 m/s. With +1 m/s, spin magnitude
changed by 2.50–3.81 rad/s at those first samples. These are local
sensitivity experiments. They omit the previous and next stroke ticks,
player reach and command interpolation. Next, check transfer to a
held-out service grid and measure the cost on already-successful shots.

## Receive 12 · transfer and adverse effects

Selected one comparison before running the second grid. Apply a 9°
opening plus 1 m/s added upward blade translation, preserving the
ball centre and collision time as in Receive 11. Re-run the unchanged
control with the same clearance filter. Count a success only when all
five air settings produce a clean opposite-table first contact. This
stricter measure differs from a rules-legal landing after hitting tape.

The held-out seed 2 grid combines four aimX values (±0.3 and ±0.9),
four aimZ values (0.55, 0.70, 0.85 and 0.95), eight powers and
eight odd eighths of spin from -7/8 through 7/8. All 1,024 met a
receiving blade and carried long if left alone. The integrated game
had 570 net-first, 253 own-half and 201 clean target-first contacts.
Another 27 landed across after a net touch. Native replay matched all
1,024 events within 3.61e-13 m and the correct tick.

| Input group | Paired | Control success | Modified success | Kept | Lost | Gained |
|---|---:|---:|---:|---:|---:|---:|
| Original, aimZ ≥ 0.5, low | 18 | 0 | 18 | 0 | 0 | 18 |
| Original, aimZ ≥ 0.5, higher | 402 | 129 | 54 | 0 | 129 | 54 |
| Held out, low | 18 | 0 | 18 | 0 | 0 | 18 |
| Held out, higher | 1,006 | 184 | 143 | 0 | 184 | 143 |

The intervention recovered the low group but lost every previously
successful higher case in both comparisons. Do not apply this offset
globally. These are controlled, single-contact changes. Neither grid
samples a genuine double bounce or validates an entire changed swing.

```sh
node native/ball/tests/serves.mjs --holdout
```

Next, quantify the reliability of identifying the low group when launch
or crossing measurements carry timestamp uncertainty.

## Receive 13 · Timing uncertainty

The nominal classification hides sensitivity to both timing and air
parameters. With the same post-bounce state, solve each of five
air models to its own crossing and expand the height using
|vy| dt + ½ [g + ρ A (Cd + Cl,max) vmax² / (2m)] dt². Drag dissipates
energy and lift does no work, so vmax² = v₀² + 2g(y₀ − 0.76).
Withhold a result if any carry is interrupted, the lower bound reaches
table height, or the window begins before the packet. These are
conditional scenarios, with no confidence probability or pixel error.

Native and Wasm vacuum checks enclosed all 82 sampled times across
both sides and detected a 2 mm margin changing from high to uncertain.
The earlier calibration suite also passed. The two release command
grids retained respectively 16 and 12 of 18 nominal low cases under
air variation alone. At ±2.083 ms, 14 and 10 stayed low. At ±20 ms
(half a 25 Hz frame) just 7 and 2 stayed low, with 34 and 58 ambiguous
among the shallow commands. Only applying the offset to definite lows
produced one gain per selection with no lost baseline successes.
These selections assume the post-bounce packet is available. Next,
measure whether it can even be observed before committing a swing.

## Receive 14 · Decision time

The return analysis used the first packet after the receiver bounce.
Verify its availability in the staged release by replaying every serve
through native engine::tick and recording the receiver swing command.
The advanced profile delays by 39 ticks and the engine gives the CPU
the previous position with the next tick number. Hence a swing at d can
see through position d − 40. No game state or commands are modified.

All 2,074 command replays agreed with the Wasm bridge on receiver bounce
tick, hit tick and hit height to 10 nm. Both low subsets had 18 hits,
each with a swing 17 ticks before its hit tick. Post-bounce positions
already visible numbered 33–38 and 35–39, including the bounce packet.
For higher commands, 77/402 and 72/1,006 had no visible receiver bounce
yet. Do not assume post-bounce data for the entire serve distribution.

After building native and release targets with CPU and match support,
run this optional replay alongside the two adapters above (repeat with
`--holdout`).

```sh
g++ -std=c++17 -O2 -ffp-contract=off -Inative native/ball/tests/decision.cpp \
  build/native/CMakeFiles/studio.dir/native/*/src/*.o -o build/ball-decision
node native/ball/tests/serves.mjs --decisions
```

Next, estimate end height from the visible position history alone.

## Receive 15 · Handle contacts after integration

On assembled main c79e832 the old head-only time limit failed against
the new shaft contacts. Bound all rolls using the 107 mm grip extension
and the 18.1 mm band radius from paddle geometry. For a head-only
claim explicitly disable the grip in the bound. Roll the static test
paddle sideways to keep the handle above the table and sweep at two
lateral offsets that separate head and grip hits.

GCC and Wasm agreed on 5,580 sweeps, 1,456 hits including 362 grip hits.
The bound enclosed every hit, excluding 2,492 attempts with known tilt
versus 600 unrestricted. All 30 arcs exclude a head at 1.35 m. Six
nominal parallel head hits at 1.10 m leave 19.939–23.162 ms before
the next bounce. The 2,074 integrated replay commands retained their
decision and intervention counts. Chromium matched the Wasm ball on
32 scene submissions, peak 1.8e-13 px projection discrepancy. Next,
audit clearance of the moving shaft in the blade interventions.

## Receive 16 · Moving grip clearance

With main a079f7d the new grip could enter the table even with a
clear head. Check the grip's projected extent and swept rotational
displacement separately, in both the pitch and vertical trials.
The clearance test covers one contact tick only. Failure means this
bound cannot establish separation. It does not establish a collision.

Native and Wasm passed four clearance cases including a low over-table
grip, a low behind-table grip and a moving handle. With a freshly built
release, the +1 m/s, +9° paired comparison now admits 16/18 low cases
on the primary grid and 18/18 on the held-out grid. All admitted lows
still land across the five sampled air models. Both high groups retain
the earlier losses (129 and 184). The primary ±20 ms subset has five
certifiable low comparisons out of seven selected. Unresolved pairs are
withheld from both numerator and denominator. Next, quantify physical
clearance and landing margins for these low replies.

## Receive 17 · Flight margins

A first-contact label alone cannot distinguish a glancing edge from
a safe landing. Use the physical post-blade state and fractional first
step. For each uninterrupted chord, minimize distance to the infinite
net half-plane and subtract radius plus the acceleration interpolation
allowance a dt²/8. This conservatively scores over-net shots, including
the approach to the tape. Measure signed edge inset, descent and time
at the first opposite table contact. RK4 error is not formally enclosed.

Three analytic chord checks and four vacuum flights at distinct
fractional phases passed on GCC and Wasm. On a079f7d the unmodified
low shallow samples produced no target first contacts. For the fixed
offset, 80 of 90 primary trials cleared the net by at least 9.897 mm
(rounded) and landed at least 240.96 mm inside the outer lines. Ten
were withheld by the moving-paddle check. All 90 held-out trials
cleared by at least 11.089 mm and landed at least 309.97 mm inside.
Downward speeds were 1.93–2.12 m/s and flight times 368–416 ms
across both groups. Five scenarios per contact are dependent.
Next, inspect the native low-return changes on genuine double bounces
in a separate staging build.

## Receive 18 · Native short-serve verification

An end-line-only selection drops genuine short balls. Compare each
unopposed second contact time with the actual blade time. Group by
height at physical contact separately from end-line height. The
a079f7d release still produced no double bounces on either grid.

In a separate build of a079f7d plus engine d3eb84f and opponent 5e761b6,
70 primary and 188 held-out serves would bounce twice. All reached a
blade beforehand (35.65–64.56 and 31.23–124.56 ms remaining), 70 and
172 below 0.9325 m at contact. Of all 258, 109 hit the net first and
149 returned to their own half. All 258 had an independent upper bound
below tape clearance inside the net width. Surface vertical speed was
−2.444 to −1.048 m/s, with launches from −4.872° to +1.933°.
The offset tested against the old engine achieved just 16/350 and
56/860 low-contact scenario landings here, one on the edge. Do not
reuse the old offset as a universal correction. These staged outcomes
are separate from merged main. Next, connect those velocities with
the actual swing command and test a native change in isolation.

## Receive 19 · Command saturation

Height alone did not explain the downward blade motion. Capture the
last receiver swing's power and spin in the native decision replay
after checking both impact ticks and hit height against the Wasm run.
Separate the same command on long and double-bouncing balls.

On the staged engine d3eb84f plus opponent 5e761b6, all 258 double
bounces used spin −1 and power 1. The low-contact lift factor in this
engine version vanishes for spin ≤ −0.72. The same command also appeared
on 172 long carries and 97 landed directly. An unconditional correction
could damage those cases. A seed 0 reproducer uses first-tick aim
(−1, 1), power 0, spin −1. Both grids passed on a079f7d too, without any
double bounces. Both browser builds matched all 32 observed ball centres
with peak projection difference under 2e-13 px. Next, check the newer
over-table slice action separately for edge, net and grip clearance.

## Boundary 1 · Descending plane

A return with no subsequent table or net event lacked an impact
location. Reintegrate the outgoing arc at 1,920 Hz and intersect
y = 0.780 m on descent. Compare in-bounds crossings with the
production event centre. Neither this projection nor the next sample
is enough to reject a subsequent edge contact.

The 54 vacuum fixtures passed native and Wasm. The inherited two
serve grids on a079f7d yielded 694 comparable interior crossings.
Staging native/engine 616ac6f with native/ai 5e761b6 yielded 2,005.
Worst horizontal error across both releases was below 1e-11 m.
The corrected slice returned 248/258 genuine double bounces. All ten
misses were long. Six seed-0 centres crossed 431–1,220 mm past the end
and four seed-2 centres 16.29–129.61 mm past it. All ten remained at
least 392 mm inside the sidelines. Two of the misses had less than
one ball radius of overhang. Next, compute continuous rim separation.

After the Receive 1 adapter builds, run

```sh
g++ -O2 -std=c++17 -ffp-contract=off -Inative native/ball/tests/boundary.cpp -o build/ball-boundary
node native/ball/tests/serves.mjs --boundary
node native/ball/tests/serves.mjs --boundary --holdout
```

## Boundary 2 · Overhang and first contact

A sphere can touch a rounded rim after crossing the nominal plane.
For overhangs, search for a minimum of squared distance to the
finite rectangle on each 1/1920 s interval from that crossing down
to centre height 0.760 m. Bisect the first inward root on approach.
This is independent of the production collision search, while sharing
the free-flight law. The reported gap covers this height band only.

Native and Wasm checks separated offsets 1 µm inside and outside
one radius. Both release grids reproduced all three nominal edge hits
(one on a079f7d and two in staging) to within 1.1 nm of event centres
including the solver separation bias. The two 16.29 mm overhangs miss
by 5.793 mm within the height band. Changing Cd to 0.44 and lift slope
to 0.50 gives an inward contact at 428.026 ms for both. Their launch
states and lag are identical. Next, group repeated states explicitly
and compare with actual collision responses across all air scenarios.

## Boundary 3 · Repeated inputs

Separate distinct (launch state, remaining impact tick) pairs from
command counts. Reproduce the fractional first step through the game
solver for all five air models and compare its contact time, centre
and normal with the fine rim search. Intervening net and own-side
events invalidate the uninterrupted extrapolation.

The two staged grids give 226 distinct double-bounce replies from
258 commands, 8 distinct misses from 10 commands, and 1,092 target
contacts from 1,130 distinct model scenarios. The two altered-air
edge cases reduce to a single trajectory. Across both main and staged
release comparisons the worst differences were below 4e-12 s,
1.01 nm and 1.4e-9 in normal-vector length difference. The standalone
fixtures passed native and Wasm. A separate 0.02 m/s inward rim probe
then showed a restitution defect. At 2 m/s around the rim the solver
discarded all rebound even though the free separation acceleration
was +192.15 m/s². Next, isolate curved-surface release from settling.

## Boundary 4 · Curved release

For a 0.02 m/s approach at normal (0.6, 0.8, 0), the previous
settling rule erased the entire outgoing normal velocity even at
10 m/s around the edge. Evaluate free normal acceleration for a
candidate tangent state, including squared velocity around the
curvature divided by radius. Travel parallel to a straight rim adds
no such term. Apply this to the table, net and tape.

72 vacuum cases across both signs, two axial speeds, six transverse
speeds and three surfaces passed GCC and Wasm to 8.1e-15 m/s.
All 4,096 seam seeds retained event agreement. The two rebuilt
releases agreed with native for 2,400 ticks each and both command
grids passed the boundary probe. A related flat-face trial at
5 m/s and 0.1 mm inside an edge still lost 17.94 mm/s compared
with an escaping ballistic bounce. Next, bound travel before the
earliest return to the face.

## Boundary 5 · Departure before settling

The settling shortcut formerly erased a weak bounce even 0.1 mm
inside the table with 5 m/s outward travel. Bound airborne duration
from below using maximum downward acceleration, then bound the
horizontal displacement over that time. Preserve the impulse when
the centre is guaranteed to clear the playing area before it lands.

144 vacuum tests across directions, speeds, distances and impact
strengths agreed within 1.1e-17 m/s of the analytic vertical velocity.
Thirteen-way splits agreed within 1.8e-18 m/s. GCC and Wasm passed.
Rebuilding both releases gave zero native–Wasm difference on 2,400
ticks each and both grid pairs passed. A separate air probe found
the bound too conservative. Of 412 outward cases with more than
1 µm clearance at departure, 110 still lost rebound. Next, resolve
marginal in-air departures under drag and spin.

## Boundary 6 · Spin and drag

When the conservative acceleration test is inconclusive near a rim,
query up to four half-step arcs and the actual height where the ball
would leave the face. Skip the query beyond two ticks of possible
travel. This is a bounded numerical fallback, with no advance of
the game's clock.

A 600-case grid of speeds, spins, normal speeds and distances produced
412 trajectories with at least 1 µm clearance in the 1/256-tick
reference. All retained their upward impulse on GCC and Wasm,
versus 302 before this change. Both releases passed native parity
and boundary grids. Testing arbitrary impact phases exposed a defect
in the Boundary 5 flat-normal check. Across 11,760 trials, 44 had
velocity disagreement above 1 mm/s and two changed event counts.
Next, remove dependence on the exact normalized vertical component.

## Boundary 7 · Split stability

One horizontal face produced normalized Y = 0.99999999999999989
at full step and exactly 1 after a split. The settling decision must
depend on the absence of lateral normal components. Check those
components explicitly. Add a 23-way split test covering 11,760
incoming phases, speeds, spin directions and edge distances.

The peak velocity discrepancy fell from 0.028229 to 0.000385 m/s.
Two event mismatches fell to zero, with maximum position difference
10.15 µm. GCC, Wasm, both integrated builds and both pairs of serve
grids passed. The phase grid approached from above the tabletop.
An additional probe approaching from outside while rising found a
missed early grazing contact. Next, bracket that first inward root
even when the ball is already descending again by the end of the step.

## Boundary 8 · Earlier rising contact

Starting 0.5 mm outside the baseline and 2 µm below the plane for
a flat contact, at 10 m/s inward and 0.015 m/s upward, the solver
reported a late face hit at 2.919434 ms. The actual first contact
was on the rim at 0.024414 ms. The original search assumed a single
minimum. Split the query at the upward velocity reversal for possible
entries from outside, preserving the clock and the original path.

Independent vacuum distance roots cover both signs at the end,
sideline and corner. All 36 early and 36 late cases agreed within
1.57e-13 s on GCC and Wasm. Both release builds and grids passed.
A related spinning trajectory into the tape makes a similar reversal
perpendicular to the mesh, which still selected a late mesh contact
at 2.355 ms instead of the tape at 0.055 ms. Next, cover net entry.

## Boundary 9 · Curved net entries

Use signed velocity away from the local face for both table and net.
Query a potential earlier rim entry only when the flight reverses,
starts within one radius of the plane, projects outside the face and
overlaps the broad-phase region. In the 700 rad/s spin reproduction
the 2.355 ms mesh event becomes the correct 0.054818 ms tape contact.

24 high-spin trials covered tape and both lateral boundaries from
both sides. Twelve clipped early and twelve reached the mesh later.
GCC and Wasm agreed with 128-way splits within 1.15e-11 s. Instant
outgoing velocities agreed within 1 µm/s. End-of-step velocity also
includes sliding on late hits and differed by up to 4.31 µm/s.
Both command grids passed on a079f7d and on the staged slice build.
Native and Wasm agreed for 2,400 game ticks on each build. Next,
verify which grazing outcomes remain stable under small launch errors.

## Boundary 10 · Launch perturbations

For each distinct launch and air-model pair crossing the target plane
within ±20 mm of the outer lines, compare nine combinations of
height (−1, 0, +1 mm) and pitch (−0.1°, 0, +0.1°). Hold speed,
lateral velocity and spin fixed. These are conditional sensitivity
probes. They do not estimate footage resolution or probability.

The a079f7d grids gave 52 mixed outcomes in 81 selected pairs. The
staged builds gave 171 mixed outcomes among 191 selected pairs summed
over both grids. Height alone changed 39, pitch alone changed 147,
with possible overlap. One of three selected genuine double-bounce
pairs was sensitive to pitch, including the previously observed
edge contact. Nominal launch identities and results across grids
are counted separately. Native and Wasm rotation tests passed.
Chromium on the preceding identical production physics rendered at
960×540 and 390×844 and passed pause and restart. Across 31 active
rally submissions the observed Three.js centre matched the Wasm
packet exactly, with peak projection difference below 2e-13 px.
Next, recheck the new integrated main after synchronization.

## Boundary 11 · Full replay parity

The Wasm checks previously covered analytic fixtures only. Run the
entire calculation on identical launch records and compare all 17
fields. Sending a 204,445-byte input through a synchronous Node pipe
stopped early at 3,735 of 5,250 expected rows, while file input passed.
Batches of 96 records produced complete reports with no field
differences on all 10,370 staged rows and 10,355 rows on the new
7e3f7e7 integration. The latter includes the updated paddle and
movement. There, 64/70 primary and 188/188 held-out genuine short
balls landed on the target first. All six remaining misses passed
the end line. The scene matched the ball centre exactly across 31
submissions. Next, distinguish positive-X long misses from stalls.

```sh
em++ -O2 -std=c++17 -ffp-contract=off -Inative native/ball/tests/boundary.cpp -o build/boundary.cjs
node native/ball/tests/serves.mjs --boundary-parity
node native/ball/tests/serves.mjs --boundary-parity --holdout
```

## Return 1 · Full-point control

The landing probe ended on first target contact and could not exclude subsequent stalls. Run `node native/ball/tests/serves.mjs --paired` and repeat with `--holdout` using release Wasm and the strike/carry binaries above. The server supplies a first-tick command only. Check every tick number and finite velocity, reject a full second below 0.05 m/s during a rally and require point/let by six seconds.

Release main 956c56e resolved 1,050 + 1,024 points by tick 653 at 240 Hz, at most two consecutive low-speed ticks. Packet spin magnitude medians (linear interpolation) were 80.123 / 65.362 rad/s at serve and 47.129 / 69.719 at return. These are end-of-hit-tick simulation observations, separate from footage and from instantaneous contact. Of 210 matched commands at |X|=1, 13 hit floor first only at positive X. At |X|=.9, 26 of 256 behaved that way. One inner pair had own/floor, and central X is unpaired. Next distinguish end-line from sideline misses and compare launch states.

## Return 2 · Directional discrepancy

A floor event cannot separate wide and long shots. The paired probe now shares the `build/ball-boundary` crossing and upper rim checks, and compares isolated positive-floor / negative-target pairs. All 13 + 26 such misses were long, 68–666 / 9.6–933 mm, with ≥255 mm lateral room. Six primary and zero holdout misses in these pairs followed would-be double bounces. All 39 launch states differed. Median impact height differences were ≤0.03 mm but positive-minus-negative blade velocity medians were +0.681 / +2.147 m/s up and +0.902 / +1.270 m/s forward. Median outgoing forward differences reached +1.383 / +1.904 m/s. These are conditional differences, not causal estimates. Next replay the exact reflected motion to distinguish physical from input asymmetry.

## Return 3 · Reflected impact control

Changing the aim is not equivalent to reflecting the actual blade. For each isolated strike, mirror the incoming ball, both poses and the expected packet through X=0, including axial spin and quaternion signs. Re-sweep and propagate the fractional first tick before predicting the next contact. Across 2,074 mirrored strikes, all nine launch components matched the expected reflection exactly, event time differences were ≤1.12e-16 s and maximum contact centre discrepancy was 2.48e-13 m. All 41 floor-first cases still lacked an earlier table or net hit. No directional bias was detected in these paddle/flight computations. Next compare controller inputs before the divergent blade velocities.

## Return 4 · Native command attribution

Rebuild `build/ball-decision` with the current native game objects. Paired replay checks receive/hit ticks and impact height against Wasm before reporting native command inputs. In all 39 discordant long pairs, power, spin and swing lead were identical between directions. Median residual |aimX₊+aimX₋| was 0.15639 / 0.11606. Example seed 2, X=±.9, Z=.55, power .05, spin −.125 led to receiver aim −1 / +.883943 on tick 317, contact 334, end margin −184 / +263 mm.

In a separate staged build of 956c56e with engine 9ee00e6 and AI 7a6b6f5, the same grids yielded zero positive-floor / negative-target pairs, four target/floor and one floor/floor. All resolved by tick 631. These peer revisions are neither included here nor proof of causation. Next isolate the lateral aim term from actual paddle approach using a controlled replay.

## Return 5 · Aim intervention

The decision replay now forks both directions of each discordant pair one tick after swing commitment. It keeps the first committed pose and incoming state, changes only the stored lateral aim to the reflected partner value and compares the held branch's contact tick, packet velocity and first surface to Wasm. All 39 baseline floor shots still hit floor and 39 controls still found the target. The median forward packet speed change for the floor group was +0.143 / +0.133 m/s. This specific aim swap after commitment did not remove the asymmetry. Next isolate how much of the observed difference follows the available blade approach velocity.

## Return 6 · Local velocity intervention

Pairwise aim barely changed the result. Translate the two blade poses during the contact tick to substitute the opposite command's impact surface velocity, with masks for neither component, Y, Z and both. Keep contact location/time fixed and require swept table clearance. Re-run the real paddle collision and preserve the fractional tick when computing the net and table margin.

All 78 directions passed these geometric checks. Nominal targets among floor shots changed from 0 to 7 with Y alone, 20 with Z alone and 39 with both. The reverse change took all 39 controls off target. All 39 recovered shots landed in all five sampled air scenarios. This isolates local surface motion as sufficient to flip these cases. It does not show that these modified poses are biomechanically reachable or that either motion is an error. Next measure the pre-contact path without modifying any pose.

## Return 7 · Approach path

Impact-only replay could not identify how the divergent velocities formed. A timestamped history of receiver root and blade centres now covers the last 32 packets through contact. For the discordant floor/target comparisons on 956c56e, median travel relative to the moving root was 626 vs 389 mm primary, 635 vs 425 mm holdout. Median absolute lateral displacement was 542 vs 130 mm and 551 vs 148 mm. Both directions reached 8.5 m/s peak. With 18 ticks from the pose before commitment through impact, the 8.5 m/s travel budget is 637.5 mm. Thus the long holdout group was operating very near that budget. These are packet-based centre speeds, separate from contact point velocity. The staged peer build had only four discordant target/floor pairs and no changes of nominal outcome under either-direction velocity substitution. Next challenge the findings away from the two grids.

## Return 8 · Off-grid challenge

`node native/ball/tests/serves.mjs --paired --outer` adds 512 command pairs at four new X magnitudes and four seeds. Four positive-floor / negative-target pairs appeared, all at seed 8, with 183–281 mm end overrun. Median root-relative travel was 629 vs 440 mm. Again no aim swap changed the outcome, while the combined Y/Z surface swap recovered all four across all five sampled air scenarios. Across these 1,024 points, latest resolution was tick 702 and longest consecutive slow run two ticks. The staged engine/AI build had 512 target/target pairs and resolved by 631. The seed dependence precludes treating the discrepancy rate as a general failure probability. Next verify the complete audit on untouched main game binaries and check consistency with the integrated release.

## Return 9 · Table slide control

The complete three audits also ran on 956c56e's own Wasm and native game objects. Their results confirmed the findings above. A distinct directional problem did appear under sustained contact. In still air with density set to zero, a 1 m/s ball sliding for 100 ms travelled 0.258037 mm too far across the table compared with the same lengthwise slide. The support step corrected Z travel for friction but omitted X. Apply the same half-step tangential correction in X on the flat face. Across eight headings and three step partitions the peak analytic position error fell to 1.014e-14 m in native and Wasm. Integrated packet parity and release replay passed. This affects sliding, not the airborne return discrepancy. Next check lateral mesh pressure under spin.

## Return 10 · Mesh motion

A 12 m/s ball pressed against the mesh by side spin showed 162 μm lateral drift against 256 subdivisions after 50 ms. Include the X reaction displacement on the flat mesh, without adding it twice against shared table support. Over two slip regimes on both faces and both lateral directions, peak 3D position difference was 16.58 μm. Mechanical energy stayed nonincreasing with no extra impacts. Native and Wasm tests agreed and the integrated replay passed. Next check the separate coupled reaction at the mesh/table junction.

## Return 11 · Coupled contact

The mesh/table seam has a dedicated coupled solver. Over 60 combinations of speed and spin, a 50 ms slide showed up to 17.56 μm disagreement with 256 subdivisions. Correct X once from the converged joint impulse. Peak position disagreement fell to 1.871 μm. No extra impulses were reported in the 60 sustained cases or event-count differences in the existing 4,096-seed split check. Native, Wasm and release parity passed. Next apply this broader pressure test to the single mesh.

## Return 12 · Single mesh convergence

Extending to all 60 speed and spin combinations uncovered up to 33.49 μm position, 0.00117 m/s speed and 0.0743 rad/s spin discrepancy over 50 ms against 256 subdivisions. Limit only sustained net support to at most one eighth tick per update. The peaks became 8.159 μm, 0.000287 m/s and 0.01823 rad/s. No extra impacts or lost support in either native or Wasm. The integrated 2,400-frame comparison remained exact. Next resolve where a sliding reaction ends before a support interval is complete.

## Return 13 · End of slip

Even with equal travel along both axes, a sliding impulse distributed across the entire step overstated travel by up to 1.344 μm in the zero-density transition sweep. On a flat table away from joint support, limit a low-drift sliding interval to the estimated time to roll for a thin shell. Keep the separate changing-slip refinement for appreciable drift. The signed 256-condition test at three partitions now stays within 4.72e-16 m of analytic displacement in native and Wasm. All 2,400 integrated frames agreed exactly. Next verify the game-level commands remain unchanged and separate engine and opponent effects.

## Return 14 · Isolated integrations

The first-surface check failed in a staged engine-only build. Seed 0, X=0, Z=−1, power .8, spin −⅓ produced far-side paddle contacts at ticks 276 and 282 before table and net at tick 403. The second contact invalidates the predicted free flight from tick 276. Tag that intervening blade separately and exclude it from uninterrupted margin estimates. Both the paired and decision audits then passed.

With the same ball code, main's game logic gave 13 / 26 / 4 positive-floor versus negative-target pairs on primary / holdout / outer, matching untouched main reports. Engine 9ee00e6 alone gave 10 / 19 / 1. AI 3ec2936 alone and both revisions combined each gave 0 / 0 / 0. These are staged public inputs, not recommendations to adjust physical constants. Next isolate the previously reported long-match rejected ticks separately from this return discrepancy.

## Return 15 · Rejected tick diagnosis

Replayed seven historical rejected ticks using main 956c56e with opponent 5e761b6 and a near pilot seeded by 881 × match seed. All exhausted the 16 event slots with eight alternating blade-edge and table contacts in one tick. First edge normals had Y between −.992 and −.829 and the blade surface was descending at 1.04–1.14 m/s. Direct ball advancement without the blade completed all seven with zero or one table hit. Translating both blade endpoints up by 80 mm recovered the isolated count in each. The optional `native/ball/tests/trap.cpp` fixture retains only the synthetic states. Link with the same objects as decision.cpp. In native and Wasm it reports seven coupled rejections. `--strict` exits 1 while any remain. The solver must not hide alternating paddle contacts by suppressing bounces.

These states are a separate stress test. The same seven match seeds completed normally on unchanged main (452 points), this branch (452, identical tick counts), engine 9ee00e6 only (523), AI 3ec2936 only (515), and both (606). This excludes a stall for those inputs, not for every possible motion. Next bound the compression region independently of the historical match seed.

## Return 16 · Compression range

A single translated-blade control can avoid the paddle entirely. Now sample 41 vertical offsets from 0–10 mm and independently vary end height to add 0 / 0.5 / 1 m/s during the tick. Across 287 paths at each speed, 81 / 21 / 0 failed and 190 / 206 / 177 were accepted with blade contact. Every rejection was the same alternating eight-pair sequence. Removing most downward motion reduced trapping, but also lost some contacts. A speed override is not justified by this local test. The engine and paddle owners can use this fixture to compare a joint-contact treatment. The ball changes do not resolve those historical coupled rejections.

Reproduce from the repository root after `npm run release` with the matching Emscripten environment active.

```bash
cmake -S . -B build/native
cmake --build build/native
flags=(-std=c++17 -O2 -ffp-contract=off -UNDEBUG -Inative)
for name in decision trap; do
  g++ "${flags[@]}" native/ball/tests/$name.cpp build/native/CMakeFiles/studio.dir/native/*/src/*.o -o build/ball-$name
done
g++ "${flags[@]}" native/ball/tests/strike.cpp native/paddle/src/paddle.cpp -o build/ball-strike
g++ "${flags[@]}" native/ball/tests/boundary.cpp -o build/ball-boundary
g++ "${flags[@]}" native/ball/calibration/carry.cpp -o build/ball-carry
node native/ball/tests/serves.mjs --paired
node native/ball/tests/serves.mjs --paired --holdout
node native/ball/tests/serves.mjs --paired --outer
em++ "${flags[@]}" native/ball/tests/trap.cpp build/wasm/CMakeFiles/studio.dir/native/*/src/*.o -o build/ball-trap.cjs
build/ball-trap
node build/ball-trap.cjs
```

Next recheck the same reports on the next assembled revision, especially any change in the blade approach or event admission.
