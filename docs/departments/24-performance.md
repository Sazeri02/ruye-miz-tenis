# Performance | department 24

## Reproduction

Use Node 22.18+ and the root toolchain. Run `npm ci`, `npm test`, and
`npm run release`. Install playwright-core only if absent on the seed branch
(`npm install --no-save --package-lock=false playwright-core@1.66.1`).
Use CHROME for a custom Chromium path. From the repository root run

```sh
node tests/perf/release.mjs
node tests/perf/browser.mjs
PERF_ISOLATED=1 REQUIRE_RALLY=1 PERF_SERVE=1 node tests/perf/browser.mjs
PERF_TARGET=desktop PERF_WIDTH=1920 PERF_HEIGHT=1080 PERF_GATE=1 node tests/perf/browser.mjs
PERF_TARGET=mobile PERF_WIDTH=390 PERF_HEIGHT=844 PERF_GATE=1 node tests/perf/browser.mjs
```

The first two commands also work with the original revision-only entry. Subsequent
examples require an integrated host, with near-side service ready for PERF_SERVE.
release.mjs tests the bundled route. browser.mjs tests the Vite development entry with release WASM. By default
it reports performance misses but only fails correctness assertions.
PERF_GATE requires every measured live-app budget check to pass and fails
on absent data. The desktop/mobile selector controls test thresholds only.
Always record the actual device, GL renderer, viewport and sample count.
A narrow desktop browser is not evidence of mobile hardware performance.

## Proposed acceptance budgets

Target | Hz | Frame interval p95 | JS callback p95 | GPU p95 | Simulation per frame p95 | Draw calls p95 | Triangles p95
---|---:|---:|---:|---:|---:|---:|---:
Desktop | 60 | 18.33 ms | 10 ms | 13 ms | 2 ms | 180 | 850,000
Mobile | 30 | 36.67 ms | 20 ms | 26 ms | 4 ms | 90 | 260,000

CPU elapsed time includes simulation and render submission. GPU execution may overlap CPU.
The budgets reserve time for browser scheduling, compositing and spikes. They are hypotheses
until tested on representative physical devices. Neither target changes fixed tick frequency.
Flag intervals over 1.5 target periods and separately count those over 50 ms.

## Integration

Import createModule from src/perf/index.ts. The default studio module passively observes
intervals and previous render counters in frame(). CPU time remains unknown in this mode.
For precise CPU stages use createModule(ctx, { manual: true }) and its profiler
(default desktop target and capacity
of 600 values per channel). In each visible animation callback, call begin(),
recordSimulation(elapsedMs) once around the whole fixed-step batch, then end(renderer.info)
after all rendering. For multiple passes, let the renderer owner reset counters once
per frame. Call interrupt() on visibility changes, pauses or aborted frames. No observer,
animation loop, networking or global state is installed by the profiler. Inspect report()
outside the hot loop. Samples are bounded independently and percentiles use nearest rank.
Missing metrics stay null. Renderer memory tracks live object counts, not bytes.

## Cycle 1 | capture control

Base 103eb86. Node 24.22.3 passed npm run build and npm test (3/3 Vitest).
Run `node tests/perf/browser.mjs` with playwright-core 1.66.1
available in the parent workspace and CHROMIUM set if outside /usr/bin/chromium.

Linux x86-64 KVM, AMD EPYC 9V74, 5 visible vCPUs, quota 4 cores, 16 GiB cgroup,
Chromium 156.0.8078.79 headless, ANGLE Vulkan SwiftShader Subzero, Three r180.
At 640×360, 20 warm-up and 120 measured frames of an isolated table and ball:
119 intervals, 60.01 fps, p95 interval 17.60 ms, p95 CPU 0.60 ms, zero late
frames, 2 calls, 364 triangles and 2 geometries. Canvas cleanup assertion passed.
This checks instrumentation only. The real / entry displayed Three r180 and 240 Hz. Gameplay, physical GPU and WASM were unverified.
Next step is to measure GPU time asynchronously and exercise sustained overload.

## Cycle 2 | GPU back-pressure

The first capture had no way to distinguish missing GPU instrumentation from
unsupported hardware. GpuTimer now checks EXT_disjoint_timer_query_webgl2,
pools six WebGL2 queries, skips occupied/saturated frames and rejects disjoint
results. Call begin() just before drawing and end() only when it returns true.
Pass ms => profiler.recordGpu(ms) to the constructor. Call poll() after the
last render on subsequent frames if outstanding, then dispose(). Recreate on
context restoration. No synchronous waits for GPU completion.

Base 3dc64f4. Build passed, 6/6 Vitest tests passed. A two-query test with
delayed availability skipped the third frame, then returned two 1.5 ms values
and reused its slots. Lost/disjoint samples emitted no values. Chromium /
plus the same control returned unsupported, gpuMs null, 17.30 ms interval
p95 and 0.70 ms CPU p95. Physical GPU timings remain unverified.
Next step is to bound presentation work under load without changing the clock.

## Cycle 3 | quality recommendations

Base 89d310a could flag misses but did not react to sustained overload.
FrameProfiler.recommendedTier now drops one tier after two consecutive windows
with over 15% slow intervals (>110% of the target period), then requires
eight clean windows (at most 2% slow) per upward step. Each window accumulates
one second of intervals capped at 100 ms each. Interruptions clear the evidence.
These are recommendations. Only the renderer owner should apply pixelRatioFor
on tier or viewport changes. Optional background detail can use useDetailedMesh
with ±15% hysteresis. Preserve simulation, player, ball, table and UI fidelity.

Build passed and 10/10 Vitest tests passed. At 60 Hz a synthetic 20 ms stream
stepped down after 100 frames and again at 200. Recovery needed 480 clean frames.
Chromium loaded / and verified nine GL drawing buffers. A 390×844 CSS viewport at
DPR 3 used 740,610 pixels at balanced vs 2,962,440 native, unchanged by rotation.
At 3840×2160 DPR 2, high used 3,686,400 vs 33,177,600 native. These are measured
buffer sizes, not frame-rate claims for those devices.
Next step is to quantify CPU submission and batching for repeated arena geometry.

## Cycle 4 | static scene submissions

Base a697c8f. A 16×16 repeated box grid exceeded the 180-call desktop budget
at 256 draws. batchStaticProps groups explicit local transforms sharing a
geometry and opaque material in XZ cells. Cell bounding spheres permit frustum
culling. Group disposal releases instance buffers and leaves shared assets to
their owners. Use only on static, non-mirrored, non-sheared props with identical
render state, never moving gameplay objects.

Build and 12/12 Vitest cases passed. Chromium / plus alternating 320×320 draws
(10 warm-up, 40 measured per path) returned 256 vs 4 calls, 3072 triangles
both ways, CPU submission p95 1.90 vs 0.60 ms. A separate single-frame RGBA
readback matched byte for byte and was nonblank. The timings are illustrative,
not a gate on other devices. Next step is deterministic WASM replay timing
using architecture's pending engine adapter in an isolated compatibility run.

## Cycle 5 | engine replay and live app capture

Base 57633fe lacked a way to read the app's private module or detect a transient
simulation divergence. readPerformance(canvas) returns a snapshot via a weak
registry. The browser runner checks the actual / canvas when src/app/engine.ts
is present, then uses a separate loadEngine() instance. It compares serialized
states and ordered events on every tick of two seeded replays before timing a
third replay without serialization. On the baseline the runner explicitly reports
the missing adapter. Build, 14/14 Vitest cases and browser fixture passed there.

Compatibility run used local copies of architecture b4e87b444d927758266d239725998172e6991000
and native/engine from 49411e3c1910b3025e2991cf6b4d8d5bb93be6ed. No dependency
branch was merged. Emscripten 4.0.10 and CMake 3.31.6 built the release.
The combined build passed 16 tests and test:entry exercised 960×540 and 390×844.
Chromium 640×360 app capture advanced tick 57 to 296 in 60 callbacks.
13 draws, 68 intervals including startup, p95 19.40 ms missed 18.33 ms,
max 141.30 ms. Seed 42 matched 2400 ticks including zero events. 600 four-tick
batches ran in 9.30 ms total with p95 0.10 ms (timer quantized; median zero).
The engine revision advanced ticks without the full game systems. This measured
bridge and snapshot overhead, not final rally cost. Next step is to separate
startup from steady state and instrument event-loop and memory pressure.

## Cycle 6 | live timing, event loop and retention

Base 0d68933 mixed app startup into the frame window and ran the isolated
controls alongside the game. The runner now samples 120 intervals following
30 warm-up callbacks, records supported long tasks and heap changes, then
unloads the game before controls. The passive module times the first input
hook through its next frame hook, including the engine and other tick work.
It excludes frames without ticks and interrupts measurement on GL loss.
Whole-render callback CPU time still requires manual mode.

Branch build, browser runner and 15/15 tests passed. A local compatibility
build used architecture 5757bbf, engine c7a117e, ball b97b1de, paddle 8ab9d6e,
movement 4038959 and opponent 3bd7d2a from their department branches.
Emscripten build, 19/19 tests, desktop/mobile entry and browser checks passed.
At 640×360 with SwiftShader, 15 calls, live update batch p95 0.20 ms but
steady interval p95 38.80 ms (38/120 late) missed desktop budget. Startup-inclusive
p95 was 46.70 ms. No observed long tasks. JS heap rose 428,200 bytes before GC.
On a separate page, after warm-up and two out-of-band collections, 200 module
lifecycles with 1200 samples each retained exactly 600 intervals per instance
before disposal, 19 browser listeners before/after, stable backing storage
(1,927,722 bytes) and +696 used heap bytes. This does not prove absence of leaks.
Replay emitted no events and p95 was below clock resolution. Next step is
to measure amortized latency over longer sample spans and distinguish idle
engine coverage from rally coverage.

## Cycle 7 | rally workload and clock resolution

Base 92cec91 could report a successful latency budget when the measured p95
was zero or only idle ticks had run. The runner now reports null for a zero
p95 budget result, tracks event kinds and rally ticks, and separately times
24 complete ten-second input sequences to estimate amortized microseconds
per tick. Use `REQUIRE_RALLY=1 node tests/perf/browser.mjs` after release to
require actual serve, paddle contact, table bounce and rally phase coverage.

Branch build, control and 16/16 tests passed. In the cycle 6 compatibility
workspace layout, architecture f2385f6 and engine 7359e64 with match fe59ce4
and render 9d1d339 passed WASM build, 21 tests, both entry viewport checks and
strict rally coverage. The 2400-tick replay matched 1243 rally ticks and 20
events (4 serves, 4 paddle contacts, 6 table, 3 floor and 3 points).
Four-tick batch p95 0.10 ms. Longer pass 57,600 ticks in 76.70 ms, mean
1.33 µs/tick including JS command setup and snapshot decoding. At 640×360
with renderer module and calibration court, 49 draws, steady interval p95
53.30 ms and eight observed long tasks. Vite warned about a >500 kB chunk.
Next step is to identify resource pressure with athlete, arena and lighting modules.

## Cycle 8 | scene load attribution

Base 3dfb8e8 reported counts but could not isolate heavy groups or shared mesh
memory. readMeshResources(canvas) walks meshes only on explicit request.
Backing stores include index, attributes, morph targets and instance matrices
and colors. Shared allocations count once. Estimates include hidden objects
but exclude textures, driver memory and render targets. Largest roots rank
single-pass triangles before culling. Actual submissions use renderer counters.
PERF_WIDTH, PERF_HEIGHT and PERF_SAMPLES (10–600) select the browser run.

Build, 17 tests and branch controls passed. The cycle 7 integration set plus
animation c2619b3, controls 9ca3274, lighting 365626b, arena fd79896,
characters 0645b05, materials 13c407e, cloth a4d3e2b, broadcast 8884517
and VFX 4b1bfa2 passed 22 tests, both entry sizes and strict replay.
At 640×360, 20 warm-up then 20 intervals on SwiftShader, all intervals were
late. P95 267.90 ms vs 0.60 ms live update p95, 59 draws, 187,910 triangles,
21 long tasks. The economy recommendation fired. Of 8,773 instances,
8,446 belonged to the arena (129,936 pre-cull triangles). The two athletes
each contributed 25,740 triangles. Mesh data used 2,761,176 bytes across 222
distinct buffers. Short sample and software renderer limit generalization.
Next step is to quantify missed simulation time under the host catch-up cap.

## Cycle 9 | simulation progress under render stalls

Base f73809a measured slow rendering without indicating whether simulation
kept up. tickProgress compares two rAF timestamps and their corresponding
post-update tick numbers, allowing one fractional carry tick. Invalid time,
counter regression or implausible extra ticks give null. Visibility changes,
context loss and explicit pauses invalidate the controlled browser run.
No simulation settings are changed.

Branch release, native smoke, 20 tests and controls passed. The cycle 8 build
passed 25 tests. With 30 measured intervals at 640×360, 5149.8 ms of display
time produced 480 updates (2000 simulated ms). Every batch reached the host's
16-step cap, with 755–756 fewer ticks than real time. P95 frame interval was
203.60 ms, live update p95 0.60 ms. The cycle 7 control in a 20-interval
comparison advanced 156 ticks in 649.9 ms, maximum 12 per batch, zero missing
ticks. Real hardware and final host behavior remain unverified.
Next step is to measure a keyboard-triggered serve through the live WASM app.

## Cycle 10 | keyboard release through the live app

Base 1e86d6f exercised synthetic commands only. Use PERF_SERVE=1 with the browser
runner on a compatible build starting in an unpaused local service turn. It
presses and releases Space via Playwright, records trusted keyup timestamps in
the test page, and correlates the release with a new local serve event. The
module stores only the last serve event tick, count and callback timestamp.
Timing ends at the event hook, excluding physical device and display latency.

Build, 21 tests and controls passed on branch. In the cycle 8 integration
build (26 tests passed), the strict keyboard test exposed a failure. Controls
9ca3274 received the release after 241.8 ms, beyond the 75 ms deadline. No
serve event in 12 callbacks. The cycle 7 control plus those same controls
delivered in 33.1 ms (32.2 queue + 0.9 until event). With controls 4b18032
and its 250 ms serve-specific buffer, the heavy build passed the same test
in 164.3 ms (163.4 + 0.9) at tick 689. These are individual measurements,
not evidence that every release survives sustained overload.
Next step is to verify presentation tier changes against the renderer adapter.

## Cycle 11 | renderer handoff

Base 723333f could recommend a lower tier but had no link to the renderer's
configuration method. To enable adaptive resolution, the host may call
`perf.bindPresentation(render, 'balanced')` once after creating both modules.
The optional ceiling defaults to high on desktop and balanced on mobile.
Only use when the host delegates maxPixels and resolutionScale. Passing null
detaches without altering current renderer settings. In manual profiling mode,
use presentationAdapter(render) explicitly after end(). No shared app change
is included. Without binding, capture remains passive.

Build and 22 tests passed. Cycle 7 compatibility set with controls 9ca3274
and render 3ddc47b passed 27 tests and strict replay. An additional deterministic
overload/recovery sequence through the actual presenter changed its WebGL2
buffer from 1280×720 to 768×432 and back. Aspect 16/9, exposure 1, one draw
and twelve triangles remained unchanged. Zero GL errors across the five checks.
Detachment preserved 1280×720 during further overload. Next step is to refine
timing resolution and compare isolated versus standard browser contexts.

## Cycle 12 | timer resolution

Base f53aa57 exposed zero medians without showing how many samples collapsed
to zero. The browser runner now probes the minimum positive clock delta and
records unresolved batches. PERF_ISOLATED=1 adds COOP same-origin and COEP
require-corp on the loopback test server only. The game build is unchanged.

Build, 22 tests and isolated controls passed. Cycle 11 compatibility passed
27 tests and both strict replay runs. Normal Chromium showed a 100 µs minimum
delta and 560/600 zero-duration batches, p95 100 µs. Isolated Chromium showed
5 µs minimum and 101/600 unresolved, p95 15 µs. Both matched all 20 events.
Whole-run mean costs were 1.375 and 1.518 µs/tick respectively. This improves
measurement resolution only. The GPU extension remained unavailable.
Next step is to report explicit target verdicts and enforce optional budgets.

## Cycle 13 | optional performance gate

Base 9711f79 could exit successfully despite a missed frame target without a
combined verdict. The app check now names failed and unresolved budgets and
excludes unavailable whole-callback and GPU timing. PERF_GATE=1 enforces that
verdict independently of correctness tests. Unresolved simulation p95 blocks
a passing verdict.

Build, 24 tests and control run passed. Enforcing the gate on the seed correctly
failed for missing adapter. Cycle 11 integration passed 29 tests. With 30
samples and isolated timing, the strict desktop gate intentionally returned
nonzero at 640×360 for 43.505 ms interval p95 vs 18.333 ms, with other measured
budgets met. At 390×844, report-only mobile mode identified 73.18 ms interval
p95 and at least 3 missing ticks on SwiftShader. The current live update and
draw distributions include startup. Next isolate those samples to the same
steady window as the frame timings.

## Cycle 14 | aligned diagnostic window

Base 5e974cc mixed startup counters into steady-state budget checks.
beginCaptureWindow(canvas, target, capacity) now observes only subsequent
passive frame hooks. Calling its returned function closes and reads the window.
Loss, visibility interruption or disposal invalidates it. No second profiler
is created during normal play. The main quality history survives a capture.
Render counters describe the previous completed submission, so the first
counter belongs to the frame presented just before the first captured hook.

Build, 25 tests and controls passed. A 400-call startup outlier was excluded
from the two 4-call samples and remained visible in full history. The cycle
11 compatibility build passed 30 tests and strict replay. 30 steady intervals
now correspond to 30 update, draw and triangle samples vs 76 startup-inclusive
intervals. Steady p95 45.34 ms exceeded budget. Update p95 0.265 ms, 49 calls,
5444 triangles and 244 ticks over 1016.625 ms met measured targets.
Next step is to compare a bundled production route to the dev instrumented route.

## Cycle 15 | production entry comparison

Base 270276b measured the dev entry only. release.mjs starts a local Vite
preview of dist, checks the production WASM response and tick progress, and
samples the same callback window without importing app internals. Browser
resource sizes use decoded bytes. The first observed canvas timestamp includes
automation overhead and is not a first-paint metric.

Release and seed route passed. Cycle 14 compatibility bundle at 640×360
used 526,827 bytes of JS and 58,579 bytes WASM. In sequential 30-sample
checks, production p50/p95 were 27.8/47.4 ms vs dev 28.8/48.7 ms. Both
advanced 232 ticks over about 967 ms. The cycle 10 heavy production bundle
used 620,538 bytes JS and 58,579 bytes WASM. Its 154.1/236.8 ms p50/p95
also missed target. A single pair cannot quantify instrumentation overhead,
but the slow rendering reproduces in the built app.
Next step is to validate against the merged host and measure graphics workloads
at production presets on a hardware-backed browser when available.

## Cycle 16 | distinguish callbacks from submitted frames

The new host 48e0af8 can skip rendering behind a WebGL fence while still
advancing the match. Base 7656a8d counted all callbacks as draws. The passive
profiler now checks renderer.info.render.frame before crediting a submission.
intervalMs and callbacksPerSecond measure updates. submittedIntervalMs, fps,
pacing checks and quality adaptation measure render cadence at the next hook.
These are submission observations, not physical scanout times. release.mjs
reports changes in the host's submitted tick marker, which can undercount
draws above 240 Hz or during pauses.

Build, 26 tests and both branch browser checks passed. A real Three control
deliberately alternated 20 callbacks and 10 renders, recording 9 render intervals.
A synthetic 62.5 Hz callback stream with alternate submissions reported
31.25 fps and triggered a downgrade. A refreshed local compatibility set using
48e0af8 plus departments 01–19 (engine 9d2f01a, render 345676f, UI 0738c5b)
passed 34 tests, strict replay and production entry. All 30 measured callbacks
changed the submitted tick in the latter run. P95 174.7 ms on software GL,
480 updates in 3483.2 ms. The dev replay matched 18 events across 2400 ticks.
Next verify integration checks on the latest shared branch when published.

## Cycle 17 | Endurance 1

Initial module-only tests cleaned up listeners but did not exercise the integrated
menu, repeated inputs or live GL lifetimes. Added a local headless run that
issues Space, observes the match, pauses with Escape, checks four paused callbacks
and uses the two-step restart. On the cycle 16 compatibility set, four 120-interval
rounds produced four serves. After explicit between-round GC, 111 DOM nodes,
60 listeners, 66 meshes, 2,105,876 mesh bytes and 7 textures remained stable.
Used JS heap increased 610,708 bytes including warm-up. Do not infer a leak
from a single run. Next compare gamepad polling and keyboard delivery.

## Cycle 18 | Endurance 2

Added a headless standard-layout pad using the Gamepad API shape and frame-spaced
button 5 edges. No hardware controller latency is implied. Simulated pad and
trusted keyboard alternated across six 90-interval rounds on the same build,
delivering six local serves. Keyboard release-to-event ages 4.1, 11.9, 1.2 ms.
Synthetic pad ages 157.3, 165.2, 117.4 ms. Last heap delta +8,388 bytes but
measured p95 submission intervals ranged 139.6–525.1 ms on SwiftShader.
Next prevent duplicate inputs from concealing misses in aggregate counts.

## Cycle 19 | Endurance 3

Naive delivered counts could mask a duplicate combined with a drop. The runner
now requires exactly one serve per release, reports failures by device and
summarizes per-metric ranges and endpoint deltas. Injected duplicate + missed
input is identified as two invalid rounds. Main cf14115 plus perf 881bf30,
engine 9d2f01a and native AI 82d7f39 passed release, 181 tests (1 skipped)
and all four 45-interval input/restart rounds in Chromium. Maximum keyboard
age was 8 ms vs 50.2 ms for the synthetic pad. Static counts were stable.
Next validate retention after warm-up on a longer run.

## Cycle 20 | Endurance 4

Warm-up growth obscured the subsequent trend. The report now excludes
configurable startup rounds from resource comparisons while retaining their
input checks. Each resource includes a median pairwise slope, with regression
tests for a transient spike and short series. 2/2 tests passed. In 12 rounds
at 45 intervals per round using the iteration 3 build, all 12 inputs arrived.
After three warm-up rounds the following nine retained identical node,
listener, mesh, texture and backing-store counts. JS heap delta +96,256 bytes,
median slope +12,831 bytes/round. These are observations after forced GC,
not proof of a leak. Next check resize and stale inputs across the pause boundary.

## Cycle 21 | Endurance 5

Previous rounds did not exercise rendering during menu resize or attempt
controller input while paused. Each round now resizes from 640×360 to 390×844
with the pause dialog open, releases a synthetic serve, restores the viewport,
checks the frozen tick, confirms restart and verifies the same buffer dimensions
and no unintended serve. The iteration 3 build passed 4/4 restarts, including
all intentional keyboard and synthetic-pad releases, with zero duplicate and
zero leaked serve events. Maximum observed delivery was 3.6 and 39.5 ms
respectively. A partial checkout reports missing prerequisites explicitly.

Run `PERF_ROUNDS=12 PERF_WARMUP=3 PERF_SAMPLES=45 node tests/perf/endurance.mjs`
after npm run release on an integrated host with near-side service, match,
controls and UI. The test alternates keyboard and emulated gamepad, samples
a dev-server window after each release, then measures retained memory after
the restart. These timings exclude hardware and display latency. Next verify
this path against the complete integrated build with all gameplay systems.

## Cycle 22 | Serve release to submitted frame

The prior keyboard probe read data-tick as displayed and stopped at an engine
event even if a GPU fence blocked that draw. Observe data-presented mutations
starting before keyup and record the first submission at or beyond the serve.
Read just the latest local event, without sorting frame history during a trial.
This measures an upper bound at mutation delivery, excluding GPU and scanout.

Local same-repository preview on architecture 1d85306, engine a7753ba, controls
37d820c and renderer eb72013, Chromium 156 SwiftShader, 640×360. A 150-sample
mobile run reduced the buffer to 512×288. P95 submission was 149.7 ms, compared
with 0.9 ms simulation. At least 1,479 ticks were lost to the catch-up limit.
With the new probe, PERF_SAMPLES=20 PERF_TARGET=mobile PERF_SERVE=1
REQUIRE_RALLY=1 node tests/perf/browser.mjs observed the engine accept Space
at tick 1041 after 2.5 ms. Submission at tick 1060 arrived 21.9 ms later.
These measurements require unmerged peers. Next compare repeated inputs.

## Cycle 23 | Repeated serve delivery

A successful engine event alone could hide a missed submission on rematch.
Wrap each input with the same observer, tear it down before the endurance
window and check timing order, elapsed components, count and tick lag per
accepted release. PERF_ROUNDS=4 PERF_WARMUP=1 PERF_SAMPLES=30 on the same
local integration accepted all four exactly once. Keyboard maximum measured
5.1 ms engine and 28.2 ms submission. Synthetic pad reached 185.2 ms and
188.3 ms respectively. Some rounds overlapped the baseline build so these
are validation samples under load, unsuitable for device rankings. All
29 performance tests passed, including mismatched timestamps and stale ticks.
Next force the pacer to skip submissions and verify that updates alone cannot
satisfy this test.

## Cycle 24 | Delayed GPU fence regression

The previous trials had no forced submission backlog. PERF_HELD_POLLS=6
withholds six zero-timeout polls on the test page after Space release only.
It verifies the engine actually served during the hold and refuses any
submission older than that update. The real host still owns all simulation,
presentation and stamps. The WebGL method is restored after the test.

On main 0b0176b with #1 a7753ba and #18 32eb579 locally overlaid, the real
browser entry passed PERF_TARGET=mobile PERF_SAMPLES=30 REQUIRE_RALLY=1
PERF_HELD_POLLS=6 node tests/perf/browser.mjs. Simulation advanced 1376–1408
while the submission stayed at 1360. The event at 1377 reached submission
1424 after the hold. Exclude the injected 160.5 ms from benchmarks.
Before injection p95 was 137.1 ms submitted, 1.2 ms simulation, 62 calls
and 62,972 triangles on SwiftShader. Next test sustained stale frames that
outlast the diagnostic window.

## Cycle 25 | Unfinished submission stalls

Completed intervals can stay at 16 ms while the last frame freezes for 160 ms.
The dev browser check now pairs simulation and submitted ticks and tracks
stale updates, maximum and terminal age and tick backlog. In strict mode,
a picture held for longer than three target frame periods while simulation
moves fails even if completed p95 is healthy. Ages are observed lower bounds.

All 32 performance tests passed. With the same #1/#18 build, 12 ordinary
updates yielded 12 marker changes and no stale samples. During six held
polls the browser recorded five stale updates, zero changes and an unfinished
52-tick backlog over 79.4 ms. Other browser tests overlapped this fault test.
Next ensure bundled builds enforce progress through the same observation.

## Cycle 26 | Production progress checks

The bundle check previously accepted simulation ticks even if presentation
never advanced. Sample a bounded trace in page context and validate it after
the run with the same freshness tracker. A stationary marker now fails. Use
PERF_GATE=1 to additionally enforce cadence and stale-age limits in release
mode. The default release target follows the host width threshold.

PERF_SAMPLES=35 node tests/perf/release.mjs on assembled main 0b0176b plus
this department produced 35 fresh ticks, 154.5 ms p95, 512×288 buffer at
640×360 CSS. With local #1 a7753ba and #18 32eb579 and PERF_WIDTH=960
PERF_HEIGHT=540 the production bundle recorded 35 fresh ticks, 706 ms p95,
768×432 buffer, 81,293 decoded WASM bytes. Both missed timing goals. They
differ in viewport, lighting and engine, so no attribution to any one factor.

Chromium 156.0.8078.79, ANGLE Vulkan SwiftShader Subzero, Linux KVM EPYC
9V74, five visible cores, four-core quota, 16 GB memory limit. No hardware
GPU, physical pad, mobile silicon or scanout validation. Next isolate the
cost of shadow casters and direct lighting with identical profiles.

## Cycle 27 | Submitted geometry by pass

Static mesh totals did not separate shadows or reflect actual culling. Added
an opt-in renderer census around renderBufferDirect. It reads changes in
Three's existing counters and groups work by scene root and r180 shadow
target name. Run node tests/perf/passes.mjs separately from timing.
On main 0b0176b plus #1 a7753ba and #18 32eb579, 960×540 CSS, five draws
averaged 60 scene calls and 112,680 triangles plus 27 shadow calls and
66,346 triangles. The two athletes accounted for 63,618 shadow triangles.
The inspected native browser frame showed both athlete shadows, court
edges and contact patches. Type checking and the pass attribution test
passed. Next avoid repeating this geometry during a motionless pause.

## Cycle 28 | Reuse paused shadows

At a fixed stopped tick the assembled game submitted 435 calls over five
frames, including 135 shadow calls and 331,730 shadow triangles. The raw
WebGL readbacks had no RGB changes over this window. When the host binds
the presentation controller, reuse existing WebGL shadow maps after a
confirmed stopped submission. Keep explicit needsUpdate, re-enable automatic
updates on resume, resize, interruption, disposal or restart and leave an
externally disabled renderer alone.

On the same #1/#18 candidate, 960×540 ?render=medium and tick 64,
node tests/perf/pause.mjs counted 300 calls with zero shadow submissions
over five frames, a 31% reduction in calls. RGB changes between the first
and last samples within this run were zero. Inspected both browser views.
The athletes still cast soft floor shadows. Comparing separate boots gave
two pixels of difference in the lit count, so this does not establish exact
equivalence across boots. Readbacks deliberately stall the GPU and exclude
timing claims. Type checking and 35 performance tests passed. Next compare
a fresh shadow render with the cache in the same paused scene.

## Cycle 29 | Paused map invalidation and equivalence

An external lighting edit while paused had no explicit invalidation API,
and separate browser boots did not establish pixel equivalence. Added
invalidatePausedShadows(canvas), plus a lifecycle test covering lost contexts
during simultaneous pass capture and map reuse.

The real #1/#18 page at tick 64 and 960×540 produced exactly zero differing
RGB pixels across 518,400 samples comparing a cached frame to a fresh
27-call shadow update in the same stopped scene. The five intervening
frames still needed zero shadow draws and the game resumed. Inspected the
paused scene after refresh. Type checking and all 36 performance tests
passed. Next reduce time spent at excessive pixel density after launch.

## Cycle 30 | Early response to sustained severe delay

At 960×540, the first 24 submitted frames of the local #1/#18 game stayed
at full resolution for 27.6 seconds on SwiftShader. Eight consecutive
intervals over three target periods now request the existing economy cap
immediately. Normal degradation, recovery and isolated stalls retain the
original policy. Explicitly paused callback costs no longer feed adaptation.

PERF_SERVE=1 node tests/perf/ramp.mjs registered one failed attempt after
a 591 ms release queue delay, exceeding the 400 ms serve buffer. A separate
no-input run applied 768×432 at submission ten and used 9,642,240 pixels
across 24 submissions instead of 12,441,600. It took 17.0 seconds. Different
input workloads prevent attributing all the wall-time change to this patch.
Inspected court silhouettes, ball, shadows and UI on both profiles. The
lower resolution softens spectator detail. Type checking and 37 performance
tests passed. Next inspect the existing contact-shadow fallback under load.

## Cycle 31 | Active shadow work after severe overload

With 768×432 pixels and an active 1024² key map, the 960×540 court still
spent 27 calls per submission drawing depth. If eight more submissions
exceed three frame periods after reaching economy, request the existing
rig's contact fallback. This keeps the stage environment and primary light,
plus projected table, ball, shoe and body shadows. It loses the detailed
projected silhouettes. Honor fixed render profiles and previously disabled
maps. Resume normal shadows after controller recovery. No WASM, camera or
input buffer edits.

On main 0b0176b plus local #1 a7753ba and #18 32eb579, the diagnostic
PERF_WARMUP=22 node tests/perf/passes.mjs recorded 60 calls and 112,688
triangles per submission versus 87 and 179,026 with the key map. Inspected
the real court at both settings. Contact shadows remained visible while the
sharper athlete projections disappeared. Type checking and 39 performance
tests passed. A separate launch run overlapped a dev server reload and is
excluded from timing comparisons.

Sequential 960×540 CSS, 768×432 buffer, 30 warm-up and 30 measured updates
per page on the same SwiftShader candidate. Set PERF_WIDTH=960 PERF_HEIGHT=540
PERF_TARGET=desktop PERF_SAMPLES=30 PERF_SERVE=1 REQUIRE_RALLY=1 for
tests/perf/browser.mjs, with PERF_RENDER=medium only for the mapped runs.

| Order | Shadow mode | Median submission ms | P95 ms | Minimum missing ticks | Space to observed submission |
| --- | --- | ---: | ---: | ---: | --- |
| 1 | mapped | 625.9 | 1098.4 | 4323 | missed, browser queued 607.9 ms |
| 2 | contacts | 500.8 | 599.2 | 3203 | 18.5 ms |
| 3 | contacts | 475.4 | 535.6 | 2991 | 24.3 ms |
| 4 | mapped | 837.4 | 1125.2 | 5315 | 20.9 ms |

All four missed frame targets. These are valid live-window observations,
not four passing test runs. After the court was unloaded, the three runs
that reached the standalone renderer fixture failed because that fixture
called the frame hook without any state. Updated both synthetic frame
calls with tick, phase, elapsed seconds and interpolation. Next guard the
shadow transition against changes during a rally.

The corrected 960×540 fallback run passed the full browser script including
the real serve, replay contact coverage, presentation, lifecycle and resize
checks. One Space release reached the engine in 3.7 ms and its submission
in 38.5 ms. Performance limits remain unmet.

## Cycle 32 | Preserve active rally illumination

The overload policy could change depth projection while a ball was in
flight. Hold any switch in either direction during a rally and skip global
fallback when another light casts shadows. A cheap per-canvas status reader
allows diagnostics to observe policy and actual depth pass separately.

The timestamped pad attempt stayed ready through the slow-device capture.
For this phase test only, use a standard test pad with no hardware timestamp
and press and release on submissions ten and twelve. It is not a latency
sample. On the #1/#18 preview, PERF_REQUIRE_OVERLOAD=1 node tests/perf/rally.mjs
observed mapped depth at rally tick 192. The controller requested contacts at
tick 272. The active depth pass stayed mapped until point tick 704. The real
broadcast cut showed the winning athlete and 0–1 scoreboard. Type checking
and all 40 performance tests passed. Next repeat entry and loss recovery
after synchronization, then profile input and GPU completion separately.

## Cycle 33 | Browser CPU profiles on integrated main

A single total could not distinguish cloth, arena and character updates.
Use Chromium CPU sampling with the real Vite route, the normal WASM game,
and a timestamp-free standard test pad. No transforms or simulation writes.

On an archive of main a079f7d plus only tests/perf/cpu.mjs, run with
PERF_SAMPLES=24 and PERF_RENDER=low, medium or high. Chromium 156
SwiftShader, 640×360 CSS, all three reached 512×288 by capture end.
Each run consumed a real serve command. Inspected each browser result
including court, players and projected shadows. Low did not have the
sharper cast silhouettes. No image evidence is stored in the repository.

| Render profile | P95 submitted ms | P95 calls | P95 triangles |
| --- | ---: | ---: | ---: |
| low | 157.0 | 66 | 65,840 |
| medium | 439.0 | 91 | 101,034 |
| high | 620.8 | 95 | 101,042 |

Cloth solver and publishing stacks accounted for more sampled JS than
character or arena stacks. Most samples were native or unattributed,
especially on high. The profile included time outside the measured frames
due to protocol round trips. Do not equate its totals to frame CPU cost.
Next align profiling boundaries inside the page and bound sampling error.

## Cycle 34 | Frame-aligned CPU attribution

Console profiling startup itself took 172.1 ms on one 48-callback trial.
Moved sampling boundaries into the page, excluded the startup and two
callbacks, assigned each sample to its nearest department on the stack
and separated intervals over 2 ms as gaps. Main a079f7d at 640×360 with
PERF_SAMPLES=48 recorded 48 submissions. The final profile covered
12,483.58 ms versus 12,485.4 ms frame time, an absolute difference of
1.82 ms. Among 12,664 samples, observed durations per callback were
0.99 ms cloth, 0.17 ms characters, 0.15 ms arena. The much larger
163.84 ms program bucket and 90.92 ms of gaps are not measurements of
GPU time. All three attribution tests passed. Next count real WebGL data
transfers to distinguish solver cost from buffer writes.

## Cycle 35 | Dynamic buffer traffic

Retained geometry bytes could not reveal how much data Three sends again
while playing. Add beginStreamCapture(canvas), a temporary count of actual
WebGL bufferSubData calls by typed view. This includes partial element
ranges. It excludes initial allocations, uniform and texture work. Unowned
views stay in the unmapped bucket. The temporary wrapper detaches after
the diagnostic, including interruption and disposal paths. Never use these
frames for latency benchmarking.

On a079f7d plus this department's pending rendering changes, Chromium 156
SwiftShader at 640×360, node tests/perf/stream.mjs observed 1,184,512 bytes
ready, 1,191,232 bytes active and zero paused over 16 submissions each.
Cloth positions and normals accounted for 1,134,336 active bytes, arena
matrices 50,176 and lighting 6,720. The active trial served once. The context
method was restored all three times. Type checking and 45 performance tests
passed. Next count unchanged writes before recommending any upload strategy.

## Cycle 36 | Compare equivalent update ranges

Raw bytes did not show whether skipping identical geometry writes would
help. An optional bounded comparison now snapshots up to 2 MiB of source
data, matching successive typed views, offsets, targets, destination offsets
and sizes. Never assume those bytes represent the full GPU contents.

The 640×360 active run identified no identical geometry writes. For
1,063,440 comparable cloth bytes, a single element-aligned changed span
per write would still require 905,040 bytes. For 47,040 comparable arena
matrix bytes the corresponding estimate was 8,480. This is an opportunity
for range tracking, not a measured time saving. Paused geometry traffic
remained zero. Type checking and 46 tests passed. Next measure bone texture
traffic because skinning uses a different WebGL path.

## Cycle 37 | Skinning uploads

A paused geometry count of zero omitted the texture path. Track only full
registered skeleton RGBA32F texture uploads via texSubImage2D, restoring both
WebGL methods after collection. Unrelated textures are explicitly excluded.

In the same real 640×360 trial each mode sent 32 skeleton updates over
16 submitted frames, totaling 73,728 bytes. Of 69,120 comparable bytes,
all were identical while paused and none repeated as whole textures in
active play. The captured paused image showed both players behind the
menu. All 47 performance tests and type checking passed. Next suppress
only unchanged bone texture refreshes during an explicit pause.

## Cycle 38 | Stationary pose texture reuse

Three r180 marks a skeleton texture dirty even when a paused actor has
identical world and inverse bone matrices. Retain only standard,
visible, already allocated skeleton palettes at an explicit confirmed
pause. Compare every authoritative matrix. Any changed world transform,
inverse, replacement texture or external texture version invalidates the
retained palette. Resume, teardown, interruption, explicit invalidation and
resize restore normal updates. No changes to live rig, input or simulation.

Type checking and 49 performance tests passed. On the same real 640×360
entry, node tests/perf/stream.mjs counted 32 palette writes and 73,728 bytes
each in ready, active and resumed 16-frame windows. The paused window
went from 32 writes to zero. The medium renderer pause fixture compared
230,400 pixels after a forced redraw, with zero differing RGB pixels and
25 refreshed shadow draws. This proves a traffic reduction, not an FPS gain.
Next test context restoration and rotation while both caches are engaged.

## Cycle 39 | Paused recovery with active diagnostics

A normal resume did not exercise loss of all WebGL resources with live
instrumentation. Interrupt the frame window, pass counter and transfer probe
in one real context loss. Rotate to portrait before restoration. Require
the same stopped tick, a new live submission marker, restored WebGL methods
and no stale diagnostic reports.

PERF_WIDTH=640 PERF_HEIGHT=360 PERF_RECOVERY=1 node tests/perf/pause.mjs
on the integrated browser entry held tick 64 from 640×360 to 360×640.
Both views had zero paused shadow draws and zero palette uploads over
five frames. Both matched the fresh 25-call shadow update at every pixel.
All probes reported interruption, both WebGL methods were restored and
simulation resumed. Inspected the portrait dialog and court. Next exercise
repeated rematch restarts with retained palettes and a changing camera.

## Cycle 40 | Palette lifetime across restarts

Six alternating keyboard and timestamped gamepad rounds, 45 samples each,
delivered every serve exactly once. With two rounds excluded for warm-up,
112 nodes, 64 listeners, 69 meshes, 2,009,280 mesh bytes and eight textures
stayed constant. Post-collection heap rose by 161,084 bytes across four
rounds, insufficient evidence to infer a leak. Maximum submitted ages were
21.5 ms keyboard and 385.3 ms synthetic pad. These intervals exclude scanout.

Those resource counts could not detect a rig still using a stopped texture
after restart. Added probes outside the timed spans and selected the host
budget when reviewing the frame window. On the 640×360 integrated browser
entry, PERF_ROUNDS=4 PERF_WARMUP=1 PERF_SAMPLES=30 node tests/perf/endurance.mjs
accepted four serves once each, with zero palette writes in each two-frame
pause capture and four in each two-frame post-reset capture. All submitted
within 178.8 ms. The frame targets remain unmet. Next synchronize with the
current assembly and repeat contract and browser smoke checks.

## Cycle 41 | Updated athlete poses on the integrated court

After the new limb solver and athlete geometry reached main 956c56e, the
same 16-frame pause capture failed. Both full textures were sent every
draw, 73,728 bytes across 32 calls. A separate diagnostic on the browser
entry copied RGBA32F values in a stopped ready pose. The largest absolute
element difference across 14 consecutive texture comparisons was 8.89e-16.

Compare world matrix entries at an absolute tolerance of 1e-12 against the
last uploaded pose. A stream of smaller changes still triggers a refresh
when it crosses that bound. Bind matrices retain exact comparisons. Changed
texture versions and non-finite transforms still invalidate the snapshot.
Unit coverage advances from 4e-13 to 1.2e-12 and changes a bind by 1e-16.

The updated entry returned 32, 32, zero and 32 palette writes across the
four 16-draw windows, with one accepted serve. The medium 640×360 forced
refresh redrew 25 depth calls and differed at zero RGB pixels compared
with the retained frame. All 50 department tests passed. Next check the
overload policy across actual automatic-quality viewport changes.

## Cycle 42 | Keep the active quality budget through a viewport resize

On the current integrated court a width change from 960 to 976 CSS pixels
re-enabled 125 depth calls over five draws even though the economy policy
continued to request projected contacts. The host resizes performance
before lighting. The previous reset re-enabled the map while the key still
used the projected path, and lighting deliberately skipped a redundant
same-tier resize.

Return the switch to lighting during resize and check its selection before
the first subsequent draw. Preserve the previous overload choice when a map
would otherwise resume. Yield control if the new viewport has its own
contact-only budget. The ready-phase SwiftShader regression on the real
entry (node tests/perf/resize-pressure.mjs) counted zero depth calls before
and after, at 768×432 and 774×428. Inspected both frames against the same
two widths before the change. Both athletes, shoe contacts, net, table,
service ball and scoreboard remained visible. This gate specifically
requires a machine with sustained severe misses in automatic quality mode.
Next check interruption of the same path and measure the active queue.

## Cycle 42a | Observe held frames through the host request event

Architecture now holds the last paused image. The former diagnostic
waited for submissions that correctly no longer arrive. The pause, transfer
and restart diagnostics now request each intentional refresh through the
host's studio:request-frame event. No test calls the renderer or changes
the simulation. An explicit paused shadow edit requests its own refresh.
The original pixel, shadow, upload, restart and recovery assertions remain.
An extra check requires zero unrequested submissions over eight callbacks.

On the intermediate integrated host d34f2e33 the 640×360 medium court and
restored 360×640 portrait held tick 64. Both had zero idle draws and zero
pixel differences against 25 depth calls on explicit refresh. The transfer
test found zero writes over 16 requested paused frames and one live serve.
Repeat independently against current main 8c8f392c with the host's own
npm run test:pause and the performance scripts. The next work is isolated
from this compatibility correction.
