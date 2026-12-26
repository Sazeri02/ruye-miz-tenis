# Performance | department 24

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
