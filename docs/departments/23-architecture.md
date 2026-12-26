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

## Cycle 12 · Browser submission checks

At ee17f44 the entry probe could accept a new CSS size while a previous orientation remained in the buffer. It also allocated a 1280×720 viewport before the first resize. Start at the test dimensions, allow up to 45 s for software WebGL, require a fresh submitted frame whose physical aspect matches CSS within one pixel of flooring, and report buffer and readiness timing. Twelve integration tests passed, including stale CSS, stale submission and future-tick rejection. Rebuilt with the 16-peer composite tree b95c22c (main cf14115) and its exact WASM. Chromium root delivered 960×540 at tick 160 and 390×844 at 432, with observed waits of 7,994 and 1,790 ms on this CPU. Both inspected images showed the complete game including the blue venue, both athletes, centered table and unobstructed score. Pause froze at 592 and reset was observed at 131. Next check a real context interruption and resize during recovery.

## Cycle 13 · WebGL interruption and rotation

At 0cf9e4e a lost WebGL context still advertised its former presentation at tick 176. Withdraw the marker during loss, mark the canvas busy, avoid submitting fences into a lost context and publish readiness only on a fresh draw. Added npm run test:recovery using WEBGL_lose_context. The branch passed 160 tests, one optional skipped, and release. The 16-peer game with this host passed 13 integration tests. Chromium at the root lost its context at tick 384, rotated to 360×640 while stopped, restored at exactly 384 and submitted again through 592 without console or page errors. Inspected both 640×360 pre-loss and 360×640 recovery images. Both showed the full players, venue, blue court and score. The resumed court was softer after adaptive resolution engaged. This is a software-rendered observation. Next integrate the tournament launch and resume path against the tournament department's openTournament adapter.

## Cycle 14 · Invitation entry at the root

The tournament observer had no launcher. Discover openTournament after its observer registers, expose the action only on full movement/AI/ball/paddle/match builds, and mount the actual fixture HUD with the native competitor order. Branch 402d252 plus this change passed type checking and 224 tests with one optional skip. On composite tree 545383c with the same host files, the Chromium root at 640×360 showed the fifth pause action, two athletes and an unobstructed score. Start tournament launched the Opal Quay quarterfinal against Dara Veil. Space produced 0–1. Reload and Resume tournament reopened that fixture at 0–0, as only completed fixtures persist. The narrow live event label truncates. The updated adapter passes a fixture seed which the old restart path drops. Next preserve that seed at the frame boundary.

## Cycle 15 · Replay the same opening

At 06268ef every tournament launch silently reused the exhibition seed. Queue the adapter's optional unsigned seed between frames, including zero, and revert to the original seed for the next ordinary restart. Fourteen integration tests passed on 545383c plus these host changes. Chromium observed the actual WASM reset calls at the root. Launch and Resume used seed 3955275239, with identical first 39 packet values. The inspected 640×360 broadcast now gave the opponent opening service for this draw. The opponent won a point and the reload menu correctly offered Resume tournament. The prior result menu still said Singles and allowed an untracked rematch. Next restrict that lifecycle to exhibition play.

## Integration checkpoint · 08:42 UTC review

Reviewed main `0b0176b849e2aee07c485124abc6f017e5689fda`. The ordered pairs below compose cleanly using local Git merge trees. Each head's PR table links at least five distinct non-merge implementation or test revisions. The counts exclude documentation-only commits. The listed Actions workflows completed successfully. Check the exact SHA again before each individual merge.

| Order | Candidate | Tested head | Linked changes | Actions run |
|---|---|---|---:|---|
| 1 | #18 | `32eb5798d0fa9857daeb64f770d88d99586963d0` | 22 | [passed](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51923482819) |
| 2 | #1 | `a7753ba45a8c9a9ccfc66cd25d94dbed78198400` | 18 | [passed](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51922946598) |
| 3 | #2 | `29a7d7ba798d736ee5d43ac9016bd6974be192a1` | 25 | [passed](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51923324150) |
| 4 | #32 | `0aa1013623621aaf78c9c69bf03cf7d7e9f9ee61` | 15 | [passed](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51923480307) |
| 5 | #4 | `aca13d9698d2a056917a939641bfd27fb6016988` | 32 | [passed](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51923514968) |
| 6 | #33 | `ee58dff98af52652b7578e210799d771ce7011a9` | 6 | [passed](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51923224550) |

### AI and engine

The first two heads produced tree `d6701af33b00105c4b91e9b79efbdab736061496`. #18 mirrors directional noise with court orientation and separates high-ball finishing from routine attack. #1 consumes the AI and native ball, blade, movement and match adapters. Clean npm install, native Clang CMake, Emscripten release, 396 Vitest passes with two optional skips, and the separately enabled QA view case passed. Native and WASM parity covered 2,400 steps with 24 events, three points and zero peak delta. The release replay checked 801 full packets and 4,005 additional samples.

- `bash tests/engine/run.sh` passed all eight native and WebAssembly fixtures. Both ran 16 matches, 541 points in 349,007 ticks and the tick 568 regression.
- `INTEGRATION=1 ENGINE=1 bash tests/ai/run.sh` passed all 16 native fixtures. Service and rally symmetry both passed 120/120 at each of three levels. Match wins by level were 0, 4 and 6 of 8. Median alternating gaps were 111–112 ticks.
- `node tests/ai/smoke.mjs`, `node tests/engine/depth.mjs` and `node tests/engine/keyboard.mjs` passed. Depth increased for all 45 paired services, median 0.345 m. Chromium Space served at tick 177, struck at 272 and 465 and reached a point at 703.
- Service realism remains open. The shorter 318 services landed 0.791 m from the net on average and the deeper 194 at 0.914 m. In a separate production WASM sweep of odd seeds 1–1023 with the receiver stepping away (+Z) and no swing, 512 landed and **none bounced twice on the receiving side**. The placement checks distinguish relative depths only. With neutral movement the stationary paddle intercepted 89 serves before a second receiving-side bounce could be assessed.

### Six-head build

The six exact heads on the stated main produced tree `545383cc0fa49da44ebfe0d9f7695d3cd55434b7`, byte-identical to the full tree tested during this review. `npm ci`, native CMake, `npm run release`, `npm run test:parity`, `node tests/engine/release.mjs`, `npm test` (536 passed, five skipped) and `QA_RELEASE=1 npm test -- tests/qa/view.test.ts` (all four passes) succeeded. The largest reported grip error was below 3e-15 m. Chromium root served at 161, hit at 256 and 449, and awarded a point at 687. `npm run test:entry` submitted 960×540 and 390×844, paused at 608 and reset to 135. Both inspected captures framed the athletes, ball, table and score.

- #2 and #32 passed `node tests/design/strokes.mjs` and `node tests/controls/depth.mjs`. All 45 control pairs were ordered, median 0.392 m depth difference. Design evaluated six stroke configurations.
- #4 passed `node tests/tournament/wasm-stream.mjs` with three native decisions, 21 checkpoint writes, a mid-game restart and two production worker fixtures matching native results. The menu entry itself is in development on the architecture branch.
- #33 passed the Vite root contact probe at tick 703 with 0 px projected gap, 4.20e-13 mm or less in world space. The four release cases independently cover the former low-grip regression.

Both the pair and the six-head build passed the same Chromium root landscape, portrait, pause and restart test. The pair paused at 608 and reset to 143. Its separate 1280×720 live grip script exceeded its 180 second software rendering limit during parallel execution after 65 of 181 frames, 128 sampled grips and zero misses. That run did not reach tick 568. It is excluded from the passing results above.

## Cycle 16 · Trusted result and next draw

At 7027230 the generic rematch could reset a scored fixture. Withhold rematch during an invitation, restore its event and round on the pause and outcome screen, and distinguish Finish event, Next fixture and Next tournament. On tree 545383c plus the current host, 14 integration tests and the new npm run test:tournament passed. Its accelerated display clock uses keyboard serve events and real WASM scoring. The inspected 640×360 result showed Opal Quay quarterfinals, Dara Veil winning 3–0 with a final 11–2 game, no Play again, and Finish event changing to Next tournament after the native table worker settled the draw. The next court and reload both showed Cinder Arch Masters quarterfinals against Dara Veil. Tested the loss path. The live bug still truncates the long name. Failed persistence currently leaves no way to continue in the menu. Next add retry without abandoning the checkpoint.

### Live grip follow-up

On the exact two-head tree d6701af, re-ran the original grip probe with twelve display callbacks per browser animation cycle, retaining its 60 Hz sample clock and real 240 Hz engine. The three layouts (1280×720, 844×390 and 390×844) each completed all 181 frames with 218 rally samples and zero misses. Tick 568 gaps were below 8e-16 m for each hand. This validates geometry and timing order only. It does not measure real-time frame rate.

## Cycle 17 · Storage failure and safe exit

At 7c2335a the only recovery was a console message. Distinguish invalid data, a competing tab, unavailable storage and a recoverable pending save. Guard disabled actions without removing them from cyclic keyboard navigation. On 545383c plus this host, 14 integration tests and the 390×844 Chromium recovery test passed. A forced first-write quota error left no slot and the menu offered Retry tournament save. Retry produced one empty event. Inspected the paused fixture, the recovery button and the separate singles menu. Leave preserved the checkpoint byte-for-byte, restored exhibition restart, and resume yielded one dialog and one scoreboard for the same opponent. Next verify the isolated table worker before starting a fixture.

## Cycle 18 · Native table availability

At c93adaf the invitation could start without a working background table. Run the session preflight on first menu open, cancel it on disposal and offer retry after failure. Do not mask storage errors. On 545383c plus this host, 14 integration tests and the extended Chromium recovery test passed. Blocking the first worker script left the slot empty. Retry recovered before the deliberate quota error. At 390×844 the table retry, save retry, fixture and exhibition actions were each visible inside the dialog, followed by one resumed fixture and one scoreboard. The new UI advertises its own session controller. Next delegate to that API to prevent double registration and provide the full draw preview.

## Cycle 19 · One launcher and one owner

The updated UI owns a richer circuit and can otherwise contend for the same checkpoint. Hand it explicit competition readiness, keep the compatibility path for earlier versions, and isolate the career desk. TypeScript, 396 tests (two optional skips) and release passed on the architecture branch. On 61b46e5 with UI 8d1b9cd and these host changes, 14 integration checks and Chromium passed. The 640×360 preview showed one launcher, no pre-written slot, then You against Dara Veil. Recorded a real 0–3 result, checked both game totals, seven settled matches and Cinder Arch Masters vs Mei Arden before and after reload. The new badge fit the round. At 390×844 worker retry, quota retry, Leave fixture, exhibition and resume passed, with one HUD. The first recovery assertion assumed the old menu suppressed Restart match. The UI instead allows restarting an unscored attempt and separately confirms leaving a fixture. The test now checks that contract. Next ensure restarting an active fixture cannot fall back to seed zero.

## Cycle 20 · A retry must not change the first server

At 8815d75 a confirmed restart during a UI-managed fixture provided no new seed. The host now resolves the registered observer's active ID through fixtureSeed in that case. Explicit seeds take precedence and the exhibition default returns after unbinding. Reject malformed seed values before they reach WASM. Cover all 32 component combinations and verify that invalid requests cannot displace a pending valid reset.

The branch passed npm test with 399 passes and two optional skips plus npm run release with the bundle size advisory. On the cycle 19 full composite and the same host files, all 17 integration tests passed. The 640×360 Chromium root started and confirmed a restart of seed 4135208716 with identical opening packet, played through a 4–11, 1–11, 5–11 loss, then recorded all seven matches. Inspected the preview, result, champion and new court. Next event and reload restored the same Mei Arden quarterfinal with seed 1757905705 and an identical 39-value reset packet. Tests use a faster display clock only for unattended play. Next review the host against updated heads and check the separate career entry.

### Integration report · pre-09:12 UTC

Base `0b0176b849e2aee07c485124abc6f017e5689fda`. Local Git composite `6276c3bf927e4123acfc33968c377f2514939479`. Each row is a tested revision, in composition order. CI links refer to the exact head when sampled. Code cycle counts are distinct implementation/test commits linked by PR ledger rows. #40, #42, #48 and #49 have a synchronization merge after the last linked implementation. No PR was merged in this review.

| Rank | PR | Head | Code cycles | CI run |
|---:|---:|---|---:|---|
| 1 | #18 | `32eb5798d0fa9857daeb64f770d88d99586963d0` | 22 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51923482819) |
| 2 | #1 | `a7753ba45a8c9a9ccfc66cd25d94dbed78198400` | 18 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51922946598) |
| 3 | #2 | `29a7d7ba798d736ee5d43ac9016bd6974be192a1` | 25 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51923324150) |
| 4 | #32 | `0aa1013623621aaf78c9c69bf03cf7d7e9f9ee61` | 15 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51923480307) |
| 5 | #4 | `aca13d9698d2a056917a939641bfd27fb6016988` | 32 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51923514968) |
| 6 | #33 | `ee58dff98af52652b7578e210799d771ce7011a9` | 6 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51923224550) |
| 7 | #43 | `8d23452913148f438081eeacc41f2106ac65a6b5` | 15 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51925462673) |
| 8 | #54 | `e5c7139c8743d76cb1fb54b831964fdf4f467118` | 5 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51924478160) |
| 9 | #48 | `5022c20068dc0f98635047d1925b40dcc2eeb605` | 7 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51924158214) |
| 10 | #42 | `d253b6447c52a53db5aa16a26201f96144386b87` | 7 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51923915277) |
| 11 | #44 | `f7fce29a9f084d42ce817ea8a4efc6f6869d5cc7` | 11 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51925340628) |
| 12 | #45 | `a05db6b1702f59465a434ada13f30e112686260e` | 16 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51925311085) |
| 13 | #51 | `7584eea69be4e1671036591ba271dc8fbc5e5043` | 5 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51924241014) |
| 14 | #47 | `807c11cdb3e8897ec6ddb9766b5b4efe02385d35` | 16 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51925065912) |
| 15 | #46 | `e921cffa805749c686d9d54e0211042a6ea3ab83` | 6 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51925543091) |
| 16 | #40 | `cc388b9a979572fd964b8c013c000ed7d9d5cf7f` | 11 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51923884902) |
| 17 | #50 | `8a5400902b66a7581fac1bf3bac02038a5040e2f` | 5 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51924230149) |
| 18 | #52 | `4f15f7df45844707bdfb9d913a8b295c884aa040` | 12 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51925206077) |
| 19 | #49 | `b39ce138b9d7d3b6e1b0d728ca4cda6f2cae1bd2` | 10 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51924181183) |
| 20 | #55 | `9b0cdc4f95ecb37116b161916b1b22859005060d` | 21 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51924565753) |
| 21 | #41 | `30207ac191590b52976f871842c7a924c5d159e4` | 6 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51923883391) |
| 22 | #53 | `8d1b9cd6a02572d2bd98f63a89f4cc9e6764564f` | 13 | [pass](https://github.com/Sazeri02/ruye-miz-tenis/actions/runs/51924692403) |

The gameplay path depends on both #18 and #1. #4 depends on authoritative fixtures, #53 enables the full preview and the host supplies fixture-aware reset. Rerun input and contact checks after the simulation and controls changes. The table is an audit record. Verify each current head against its tested revision before release.

The separate two-head grip probe on `d6701af` completed again under the original browser scheduling after raising only its software-renderer timeout. Each of 1280×720, 844×390 and 390×844 completed 181 frames, 218 rally samples, zero misses, and both tick-568 gaps below 8e-16 m.

**Service follow-up for the AI and engine owners.** The #43 sampler on the AI/engine pair measured 7 clean returns from 72 short-direction serves. I tested an independent 1,050-command grid against the current integrated WASM. Five lateral aims (−0.90 to +0.90), seven depths (−0.90 to +0.90), six powers (0.10 to 0.85) and five spins (−1 to +1), uniformly spaced, with a single serve command on tick 41 and cycling even seeds 0–62. Replayed the post-bounce packet without the receiver using the native ball integrator. Zero unopposed double bounces on the receiving half. For the +0.90 depth group, 42 return contacts were at or below net height plus one ball radius. Their first impacts were 37 own-half and 5 net. Launch elevations ranged from 1.78° to 5.26°. A diagnostic fixed-speed sweep at 0.125° intervals, preserving azimuth, position and spin, found first clean landings from 8.5° to 19.5°, median 13.44°. This variation rules out treating a single elevation as universal. No runtime coefficients changed. With an additional 360 directional probes, all 1,404 directly comparable first surfaces and tick deltas agreed between native replay and WASM. Six samples lacked an uninterrupted first-surface comparison.

On this peer composite npm ci, native Clang CMake, release, parity (2,400 ticks, 24 events, three points and zero delta), release replay (4,806 samples), the six reference service checks and the four release view checks passed. The default suite had 614 passes and seven skips. The keyboard check served at 161, struck at 256 and 457 and scored at 685. The broadcast branch moved after capture. Retest its newer head separately.

## Main a079f7d and career entry

The main tree ce9662bb matches all 25 audited heads exactly. Fresh native build,
WASM release, 2,400-frame parity (24 events, peak error zero), 4,005 replay
samples, four release views and 637 tests passed (seven conditional skips).
Root Space reached one point at tick 703. I observed the native service again
using the 360-control grid and 1,050-control sweep. All 330 negative-maximum
spin requests exited with positive projected topspin, minimum +46.94 rad/s.
No unopposed double bounce. Of 42 low short-placement receives, 37 bounced
on the receiving half and five reached the net first. Native replay matched
1,404 of 1,404 eligible first surfaces and ticks. This needs joint engine,
QA and opponent review. No coefficients or launch positions changed here.

### 21 · The desk ran an exhibition during training

On Chromium at 760×478, the old desk advanced tick 368 → 956 during setup.
Pause on desk mount and request a fresh match only on active fixture notification.
With the same training sequence the tick stayed at zero on both reads. The
prototype advanced to 51 on the paused court. Added the real browser path
in tests/integration/career.mjs. The pause menu still read Singles and generic
player names. Next bind the HUD to the actual fixture on launch.

### 22 · The career fixture was labelled as an exhibition

Defer the HUD, forward its hooks and pass the active names, best-of format
and round. Keep the tournament slot off this route. The Chromium entry at
680×478 showed no stray pause control on the desk, Ari Nouri and Ines Valo
on the board, and River Open · Quarterfinal on pause. Verified the same
labels at 760×478 and no Tournament action. The stationary background still
drew 1,040 WebGL calls over 16 callbacks at 640×360. Next avoid idle redraws
without interrupting navigation, resize or recovery.

### 23 · Redundant draw calls on a stationary desk

Keep processing module frames and navigation. Skip only GPU presentation
while an open desk owns the pause and its first image remains valid.
Instrument all four WebGL2 draw variants. Browser observations changed
from 1,040 redundant calls over 16 callbacks to zero. 65 first-frame draws
became 120 after a 390×844 rotation at tick zero, with the desk still visible.
The full court resumed from tick 64 to 276. The menu still offered a match
restart without a career seed. Next enforce career-only result ownership.

### 24 · A restart could open an untracked match under career names

The exhibition menu offered Restart match and would have offered Play again
after the career controller had already recorded a result. Supply pause only
to the fixture HUD. Reset from the tournament module's stable fixture seed.
Extract the tournament test clock for a complete, accelerated Chromium match.
The real WASM received seeds 0 and 2247997162 exactly once apiece.
At 680×478 neither restart action appeared. River Open finished 0–3 against
Ines Valo, 1–11, 1–11, 9–11. Continue career and a full page reload showed
one matching result and rank 99. The dimmed summary still showed behind
the result dialog on the old UI. Next bind the registered career host in
the pending desk and test the new UI with the seeded draw.

### 25 · Preserve the desk between seeded appearances

A legacy event listener alone could neither hand off the native draw seed
nor reopen the desk without navigation. Prefer the registered host callback
when available and never also subscribe to the legacy event. Add three tests
for listener cleanup, journal writes, replacement and unsigned seeds. The
build and 20 integration tests passed on this branch. In a sibling composite
with career 5438db0 and UI 4df6234, FROM_MENU=1 SEEDED=1 npm run test:career
opened the root pause menu, confirmed entry, trained, selected the seeded
8-player draw, launched against Lina Chen with seed 1392468164 and scored
0–3. Inspected the populated court, pause and result, which had no underlying
summary bleed. View court → Continue career → Record showed one loss. The
next fixture had Omar Rafi and a distinct seed with one board and no page
reload. A subsequent reload still showed one loss. The registered API can
request opponent difficulty, but native tier selection is not implemented
by this adapter. Next verify the overlay on return to training and handle
partial engine builds explicitly.

### Independent service audit

Integrated f7c68488 with engine e78884f, opponent 5e761b6 and ball 2ffe2fc
against main a079f7d. I sampled WASM at the first far bounce, advanced the
ball separately in native code and classified a second receiver bounce as
short. The 1,050 and 1,024 command grids had 70 and 188 short deliveries,
64 and 184 returns to target. All ten errors had positive lateral aim at
0.9 or 1 but missed long, within the sidelines at the descending 0.78 m
crossing. Main had no double bounces on either grid.

A separate 1,440-command stress sample used seeds 4, 18, 76, 152, 416, 2026,
6144 and 98766, aim X ±1, ±0.94, ±0.82, ±0.7 and 0, aim Z 0.84 and 0.98,
power 0.02 and 0.12 and spin ±1, ±0.65 and 0. All 1,440 were short on staging
and none on main. All staged returns reached the ball before the next bounce.
1,213 landed, 118 went long, 95 reached the net first and 14 hit the
receiver's half first. Positive outer aims missed 166/320 versus 12/320 on
the negative side. All 288 full cuts reversed spin on staging. Spin −0.65
still gave positive projected topspin. These grid counts do not estimate
match frequency. The combined native low-return assertion needs follow-up.

## Cycle 26 · Return to the career desk

On the integration candidate based on a079f7d (23 heads, tree 159bb9f67885b159ca4a0b82ca7eb076900d712d), the finished scoreboard still received frame calls and its menu button was visible behind the second-week desk at tick 27359. Retire the HUD when the desk pauses after a result. A match pause keeps the HUD. Inspected the returned desk, paused court and next opponent in Chromium. With this change the old score and dialog counts were zero, the second match had one HUD, and the 0–3 Lina Chen loss survived reload. The next opponent was Omar Rafi. Used `npm run build`, `npm test -- tests/integration` (21 passed on branch and candidate), and `FROM_MENU=1 SEEDED=1 npm run test:career` on the candidate. Next address repeated identical paused presentations.

## Cycle 27 · Stop repeated paused submissions

The release preview submitted 32 fences during 32 consecutive animation callbacks after pausing at tick 48. Keep running the menu and controls, but stop re-submitting a settled court until restart, resize, recovery or resume. Allow the high profile to finish its eight still samples. The candidate release with this change submitted zero additional fences over 32 callbacks at the same tick and resumed. Visually inspected the pause dialog and restored wide camera in Chromium at 640×360. Used `node tests/integration/paused.mjs` and `npm test -- tests/integration` (22 passed). Next verify measured score clearance when a fresh career HUD is installed without a viewport change.

## Cycle 28 · Career score clearance

On actual main 956c56e a new career board had no broadcast ResizeObserver. The camera first connected before the desk launched a game and a second fixture can arrive without rotating the device. Invalidate display layout on both HUD installation and retirement, allowing the normal pre-draw resize hook to reconnect the camera. `npm run release`, `npm test -- tests/integration` (22 passed) and `SEEDED=1 npm run test:career` verified both boards were observed. Inspected the wide court, pause, winner, cleared desk and subsequent board. The fixture paused at tick 15, resumed at 71, completed 0–3, and reloaded with the correct result. Next measure paused CPU work and keep gamepad navigation live.

## Cycle 29 · Controller navigation during a held frame

A stationary menu still ran the entire scene update. In 64 browser callback samples at a fixed tick the median was 0.3 ms and p90 0.6 ms. Exclude the unchanged 3D scene modules from the idle callback list only on a settled pause. Reset, resize, controller navigation and live updates retain their normal paths. Repeating the same measurement gave median 0.1 ms and p90 0.2 ms, with no extra submissions. These are rounded single-run Chromium timings, not a hardware benchmark. Inspected the wide pause and resumed court showing the RB cue. A synthetic standard controller moved focus to How to play, back to Resume, and resumed the match. `npm run build`, `npm test -- tests/integration` (23 passed), `node tests/integration/paused.mjs` passed. Next test a CSS viewport change while the GPU is held.

## Cycle 30 · A paused viewport can change without a window resize

Changing only the CSS height from 360 to 300 px at 640 px wide left a stretched 640×360 buffer. Observe actual canvas size changes and coalesce invalidations until the next available draw. Identical notifications cause no redraw and disposal disconnects the observer. On `npm run test:pause` at tick 48 the new buffer was 640×300 after exactly one new fence. Restoring 100dvh and navigating with the standard gamepad test resumed play. `npm run test:recovery` held context loss and restoration at tick 368, rotated to portrait and submitted tick 576. Inspected both portrait and landscape captures along with the paused menu and resumed court. `npm run build` and `npm test -- tests/integration` passed 24 tests. Next verify the exact candidate against the independent department branches.

### Independent 09:42 checkpoint

Verified main 956c56e30be5b30f4823a38691904debcf3cebae with a clean CMake and release build, 855 tests passed and ten conditional skips, all four QA release views, 2,400 native/WASM packets with 29 events and zero peak difference, and 4,806 replay checks. `node tests/qa/series.mjs --stress` ran 8,533,872 ticks, 8,342 points, 443 games, 128 matches, 167 deuce observations and a 54/74 split of winners. The accelerated Chromium QA driver verified 95 scoreboard updates in a five-game match and no leaked results after restart. Keyboard cut and top landed 0.159 m and 0.304 m past the net. Separate staged short-return and signed-spin findings belong to their tested combinations until Claire integrates the corresponding changes.

## Cycle 31 · Explicit capture while paused

The performance diagnostic from #100 f7d40e1 timed out waiting for repeated `data-presented` writes on the held court. Give diagnostics and paused scene edits a synchronous way to request asynchronous work via `studio:request-frame` on the canvas. The event clears old still samples. Presentation stays behind the GPU fence. `npm run build`, `npm test -- tests/integration` (24 passed) and `npm run test:pause` confirmed two requests produced exactly one new medium-tier submission and zero clock advance at tick 48. Another CSS-only resize produced exactly one frame. Inspected the menu and resumed broadcast with the gamepad cue. The old performance probe needs to send this event. Next verify the matching performance adapter and integrated release.

## Cycle 32 · Resolve the paused HDR image

On composite 34cd0628 plus #102 4e8436c the previous high-profile renderer stopped after eight samples while still reporting 72 calls. The optional renderer check timed out waiting for the fully cached presentation. Allow one bounded extra pass when a completed exposure still reports scene work, with equivalent behavior on the single-exposure fallback. The same high-profile Chromium test settled at tick 320 with eight samples, one call and two triangles, resumed at tick 384 with 96 calls and no rejected pixels. Inspected the live court, paused menu and resumed gamepad view. Both players and the full table remained visible in live play, and the paused menu kept the focus ring clear at 640×360. Production build and 25 integration tests passed. The pause test held tick 48 with zero submissions over 64 callbacks, coalesced two requests into one submission and resized once. Next check final integration and the paused performance adapter.

## Cycle 33 · Surface conditional release failures

The normal suite skipped 18 tests in the integration cut used for the 10:12 review. Running the optional groups exposed a missed low-wrist pose and skin intersections in all four character scenarios. Added `npm run test:release` after the production build, enabling all three sets of flags and preserving child exit status. On main 8c8f392 the filtered QA views and native gait checks returned 0 with 5 passes. Filtering the low-wrist case returned 1 with a measured 0.76335 m against the intended <0.65 m. This reproduces the existing defect. No pose tolerances changed. The same build served the court at 960×540, logged zero native/WASM drift in 2,400 ticks, and completed eight scripted matches with 431 points. Next prevent stale artifacts from polluting the release evidence.

## Cycle 34 · Reject stale distribution files

A disposable copy with one byte appended to dist/wasm/studio.wasm still returned success from the filtered presentation test. Verify both distribution files against the built public pair, check binary validity and instantiate the real module. Require the full adapter mask, 240 Hz and a V1 initial snapshot at the opposite serving end. The same corrupt copy now exits 1 before Vitest, with the offending path. `npm run test:release -- tests/integration` passed 26 checks including stale glue, stale binary and equal but invalid binary cases. Root preview presented at ticks 160 and 448 in desktop and portrait, with restart at 144 from tick 608. Next exercise native/WASM comparisons with actual fixture seeds beyond zero.

## Cycle 35 · Reproduce nonzero fixture seeds

The command-line trace always reset to zero. This prevented replaying browser fixtures that start with the other side serving. Native --trace now accepts an optional unsigned 32-bit seed, preserving default behavior. Extended the parity entry to run the original trace plus five 800-tick fixtures, including observed circuit seeds and 4294967295. Built native and release, passed native smoke and `npm run test:parity`. Six fixtures, 6,400 comparisons, 60 events, seven points, maximum difference zero. The native CLI rejected blank, negative, overflowing and trailing-garbage seed arguments. The full cycle 33 release run also completed with 1,013 passes, zero skips and five known failures (low wrist and four elbow-surface replays). Next make the packet checks reject malformed records shared by both runtimes.

## Cycle 36 · Reject malformed score and event fields

Seven red tests demonstrated that the JS reader accepted negative, fractional or overflowing score fields, contacts from a different tick and negative event speeds. Match the native signed score and event invariants and correct the stale timestamp in the loop fixture. Added coverage for a nonzero byte offset and mutation of the original packet after decoding. The filtered release suite passed all 40 checks covering integration, QA views and low grips. Production build and all 6,400 native/WASM comparisons passed. Chromium keyboard cut service landed at 0.157 m, CPU contact 566, near-side bounce 662 and point 812. Next check that failed native steps cannot masquerade as valid gameplay when the ABI returns an old snapshot.
