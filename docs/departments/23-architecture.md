# 23 · Architecture and integration

## Cycle 1 · Browser to C++ boundary

The seed exported only the timestep. Added a versioned field-wise snapshot and event ABI, strict decoder, per-tick dispatch, Three module host and a static alignment fixture for standalone builds. npm audit dropped from four findings to zero after dev-tool updates. CMake native ran 480 ticks. npm test passed 2 cases, npm run release and CAPTURE=../cycle1- npm run test:entry passed Chromium WebGL2 at 960×540 (tick 76) and 390×844 (143) with one WASM response. Inspection showed cropped portrait net ends and support posts intersecting the top. Address projection and alignment next. No gameplay is inferred from calibration ticks.

## Cycle 2 · Projection and occlusion

Cycle 1 (b4e87b444d927758266d239725998172e6991000) cut off the net in portrait. Fit the projected court bounds when no broadcast rig is installed. Corrected leg height, net visibility and shadow depth cues. Three tests passed including 72 projected points within the 7% inset at six aspects. npm run build and the entry check reached ticks 144/292. Both Chromium views showed complete net ends and clean tabletop corners. The independent composite with arena but without lighting passed 71 tests yet produced an almost black court. Next separate lighting and ball ownership from the fallback table and assert luminance.

## Cycle 3 · Partial integration

With d04cb65989e12e4f2950fbc0dcf166a6fef8ad1e the arena replaced both the ball and light rig. Split those responsibilities, reuse the materials library if present and check central court luminance at 2,048 samples in each browser view. Standalone ticks 192/464 with 100% lit. The previously dark composite now reached 100%/94.1% with legible table, ball and net. A disposable overlay of all 24 peer branches passed 115 Vitest tests and built WASM, reaching ticks 176/432 with 99.4%/97.4% lit. Both views showed two athletes, scoreboard and arena. The independent rig and renderer presentation hooks still need coordination. These tests do not establish playable rallies.

## Cycle 4 · Single presentation path

At ac62bfc8a03cabe8b48c5218233cd2fee9a9e0f9 the render module's present() was never called and two owners resized the buffer. Added explicit presenter dispatch, CSS-aware sizing, visibility and context pause/resume, and idempotent shutdown. Changed the initial seed to 0 for a near-side first server. Four Vitest cases passed including exactly one resize and one presentation per path. Standalone Chromium reported three at ticks 144/384. The 24-peer overlay passed 152 tests, 480 native ticks, release build and both Chromium views via render at ticks 176/448. Both athletes and scoreboard were visible. Paddles were absent and two independent pose binders appeared on newer peer revisions. Verify binding order next.

## Cycle 5 · Equipment and pose ownership

At 5757bbfe105753bdde450c0f620b02e0b2815fc7 the blade was invisible. Added original world-space wood and rubber meshes driven by the two C++ poses. Initialize animation before characters to give the skinned root one retarget path. Published build and ABI instructions. Five standalone tests passed, including both blade face planes at ±6 mm, grip offsets at −130 mm and disposal. npm run release and Chromium passed at ticks 172/404. In a disposable 24-peer overlay both browser sizes showed two posed players and paddles at ticks 176/448. That overlay passed native and release checks but only 176/177 tests. Animation 931d7eb expects a wrist offset of 85 mm, while characters 426303d maps the hand directly to the grip. Defer that pair pending joint verification. Next wire pause and restart, then recheck the peer heads.

## Cycle 6 · Menu integration

At f2385f6 the UI had no way to control the simulation. Passed pause and restart actions to the UI module. A paused app keeps frame hooks alive for gamepad menu polling and performs no steps. Restart is queued between frames. Six standalone tests passed. The engine 7359e64, controls 9ca3274 and UI b8c4ac7 composite with ball, paddle, biomech, CPU and match passed 32 tests and the native, WASM and desktop/portrait entry checks. Escape froze the tick at 392 across the restart confirmation and cancellation. Resume advanced ticks. Confirmed restart rolled back to 67 by the next observation. The same WASM in Node emitted serve, paddle, two table contacts and a point at tick 408. Separately, animation c2619b3 with characters 0645b05 now passes all 22 joint tests. Next test an actual keyboard serve to score via the browser and harden repeatable cross-platform replay checks.

## Cycle 7 · Determinism and compiler compatibility

GitHub job 160520378908 failed at the shorthand aggregate reset on cd4afab, although local GCC 14 compiled it. Use explicit value-initialization and Clang for the native CI lane. Added a native trace command and npm run test:parity after the release build. GCC 14 and Clang 21 both matched WASM over 2,400 packets in the 23-PR composite, with 25 events and three points. Largest field difference was zero and the second WASM replay matched exactly. Standalone fixture parity had zero events as expected. Release and Chromium checks passed at ticks 171/431. The 23-PR overlay passed 230 tests and the pause/reset checks, but the separate engine keyboard test timed out at 20 seconds on software WebGL. Next verify CI and diagnose keyboard-to-score timing.

## Cycle 8 · Input during slow presentation

The 25-PR overlay at 09a1d75 passed all 288 tests, parity, two browser sizes and pause/reset. A keyboard probe then showed a Space release arriving 328 ms after its timestamp. The 250 ms serve window dropped the toss. Added non-blocking WebGL fences so new work cannot queue behind an unfinished presentation, retained simulation updates and used the controls module's supported 400 ms ready-state window. Return buffering is unchanged. Seven standalone tests and both browser sizes passed. In a repeat composite probe the next release sampled at 4 ms and produced a serve at tick 161, paddle at 256 and bounce at 284. CPU WebGL has variable latency, so these observations are not a physical-device frame rate guarantee. Next check the score and audit refreshed heads.

## Cycle 9 · Connect adaptive resolution

The host collected passive samples but never bound the renderer. Added an optional binding that only changes pixel budgets and scale, retaining each render profile ceiling. At bd57318 the department build passed 86 tests and release. A disposable game build added performance 881bf30, camera 2d26989, engine e7eff58, movement, controls, CPU, animation and characters to the same host. On its real Chromium root the 800×450 canvas started at full resolution and dropped to 640×360 at tick 736 under software WebGL load (36% fewer pixels). Portrait used 288×512 at tick 1072 for a 360×640 viewport. Inspected both views with two full athletes, visible table and clear score. The venue was the fallback court in this focused build. A separate full-venue pre-change stress probe exceeded 120 seconds, so these are allocation measurements, not an FPS comparison. The branch then fast-forwarded to cf14115 with app changes preserved. Next prevent a policy change from clearing the drawing buffer during a skipped presentation.

## Cycle 10 · Prevent policy-driven blank frames

At 879e9e9 the monitor could call setDrawingBufferSize via configure before the pacer rejected a frame. Queue only the newest budget and flush it directly before submitting a replacement. A busy-fence regression now observes draw, no resize, then exactly one resize immediately followed by draw. Ten integration tests and type checking passed. Rebuilt the same game composite in Chromium and inspected both root views. At tick 736 the 800×450 court used a 640×360 buffer, and by tick 1072 the rotated 360×640 view used 288×512. Both contained two full players and the score. Window events still bypass this protection. Next coalesce ordinary viewport changes while preserving camera projection and module callback ordering.

## Cycle 11 · Rotate the viewport without losing the last submitted image

At 358745b a DOM resize still bypassed the fence. Invalidate the layout in event callbacks, poll without blocking and prepare the latest viewport on a ready update before the normal simulation and camera hooks. Eleven integration tests and type checking passed. The regression recorded a skipped frame with unchanged projection, one resize for two invalidations and a new 0.5625 aspect before the next two draws. In the focused Chromium game build, both inspected captures framed two athletes and an unobstructed table. The 800×450 buffer had tick 256 and the portrait 360×640 submission reached tick 592. The full-venue QA harness still waits only for simulation tick and uses a 12 s startup deadline, which failed twice under concurrent CPU rendering. Next bound and diagnose actual browser presentation readiness.
