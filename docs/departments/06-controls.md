# Player controls

The app calls `createModule(ctx)` from `src/controls` once, then `input(command, snapshot)` before each 240 Hz step and `dispose()` on teardown. The v1 command is for player 0. Positive X points to the right, forward movement and deep placement use negative Z. The spin field requests less or more topspin with values from -1 to +1. A negative request does not guarantee reversed ball rotation. Native code decides contact, timing tolerance and outcome.

| Intent | Keyboard | Standard gamepad | Touch |
| --- | --- | --- | --- |
| Move | WASD | left stick | drag Move |
| Place | arrows | right stick or d-pad | drag a shot or tap or drag Place in press mode |
| Drive / Loop / Push | J / K / L | south / west / east | labelled keys |
| Block / Smash / Serve | U / I / Space | LB / north / RB | labelled keys |
| Spin trim | Q / E | LT / RT | Back, Base, Top |
| Precision | left Shift | left stick click | small drag |
| Cancel backswing | R | right stick click | slide inward until Cancel, then lift |

Hold to prepare, release to commit. A full backswing takes 360 ms. Charge is capped and never fires on its own. Each release stores the placement and trim for a single step, expires after 75 ms in a rally and is superseded by a newer release. The toss deadline defaults to 250 ms. The integrated game configures 400 ms, plus up to 600 ms of measured event dispatch delay only while waiting to serve. During rallies select a stroke. At ready only the near server can use Serve. No ball position is read.

Hold a keyboard shot to see the release key and backswing bar. Release earlier for a shorter backswing or press R to cancel. A full bar means the hold has reached its limit. Contact still depends on the rally. **Input expired** means the command missed the sampling deadline and no swing was sent. Make a fresh press to try again. Tap mode skips the hold prompt.

The touch panel dims unavailable strokes and removes them from tab order. A focused active shot accepts Enter or Space. After the toss its focus clears so movement keys work immediately. Rotating or resizing the viewport during a drag cancels the gesture. Start a fresh drag in the new layout. Selected spin and the last completed tap-mode placement survive the layout change.

Move gently within the inner half of the pad for precise footwork. The outer tick marks give full travel in any direction. A second finger can select spin on contact while you keep moving. When holding a shot, the dot shows the touch aim after the response curve and margin. The bar along the lower edge fills over the configured hold time. With reduced motion it appears only at full hold. Lift to commit. The bar does not predict the resulting speed or contact.

In the game URL, `?controlMode=tap` sends a stroke on press at a fixed base effort and holds a released direction or spin selection for one second for sequential input. A separate trigger pull stores its peak, while a held trigger uses live pressure. Releasing an already used modifier leaves the next stroke neutral. Use `?controlHand=left` to put the shot buttons on the left or combine them with `?controlMode=tap&controlHand=left`. Tap Place or drag to refine the target. A shot uses the target at the instant you press it. Lifting from Place retains the last target. When Place has keyboard focus, use arrows to adjust the target and Home to centre it. Charge, timing and collision outcomes remain separate. Each shot still requires a fresh button action. No setting is stored. Explicit host options take precedence.

Optional second argument accepts a full replacement key or button map, gamepad index, left-handed touch layout, touch visibility and tuning. For example `createModule(ctx, { tuning: { trigger: 'press', tapPower: 0.62, margin: 0 } })` removes the hold requirement and allows full reach. The default margin reduces maximum aim by 12%. Analog dead zone, response exponent, charge duration and both buffers are configurable.
Forward aim increases effort by up to 25% of the remaining charge range. Short aim reduces it by up to 25% of current charge. Set `tuning.depthPower` to zero for independent depth and power. The normalized aimZ command is always preserved.
Placement is retained for 32 ms after key, d-pad or aim-stick release to tolerate fingers lifting a few milliseconds apart. Set `tuning.aimHoldMs` to 0 for strict placement or up to 1500 for one-handed sequential aiming. A new direction replaces the prior aim. A completed stroke, cancellation, blur or disconnect clears it.
During a backswing, spin released just before the shot uses the same grace period. Analog triggers use a 5% dead zone by default. Set `tuning.triggerDeadZone` to adjust it.

## Gamepad calibration and recovery

Try `/?padMoveDeadZone=0.20&padAimDeadZone=0.10&padTriggerDeadZone=0.06` if the left stick drifts but the right one is accurate. Raise only the affected control until it rests at zero. These settings last for the current URL. Explicit host settings for the same fields take precedence.

| URL parameter | Host tuning | Range | Default |
| --- | --- | --- | --- |
| `padMoveDeadZone` | `padMoveDeadZone` | 0–0.6 | shared `deadZone` (0.14) |
| `padAimDeadZone` | `padAimDeadZone` | 0–0.6 | shared `deadZone` (0.14) |
| `padTriggerDeadZone` | `triggerDeadZone` | 0–0.5 | 0.05 |

Stick thresholds use radius, including on remapped axes. The remaining travel still reaches full speed and all four corners. In hold mode, a quick return to neutral within the configured grace (up to 50 ms) can span several reports. The shot keeps the prepared aim and spin. A direction change, renewed pressure or settled adjustment takes precedence. Movement always follows the live stick.

A neutral spare can take over with a deliberate input when the current pad is idle or disappears. The handoff threshold is 0.35 stick radius or 0.4 rescaled trigger pressure, with a lower 0.25 threshold to rearm. A larger configured stick dead zone takes precedence. These are control choices, separate from the [simulated service measurements](../reference/analog.md). Set `padIndex` to pin a slot. Menu navigation is managed separately by the UI.

After interruption, release held controls or centre the affected stick to reuse it. Other controls remain available. A screen-reader status reports availability and held inputs. A supported controller gives one short pulse on the player's paddle contact after a gamepad shot. Use `?controlHaptics=off` or host option `haptics: false` to disable it. Reduced motion also suppresses pulses.

## Diagnosing late input

Use `readInputTiming(canvas)` from `src/controls` inside the app to read the most recent stroke evaluated at a simulation poll. The result is null before the first stroke or after disposal. A delivered stroke means the command was accepted at input sampling. The solver decides when and whether contact occurs. Cancelled, superseded and phase-ineligible commands do not replace this reading. Use `control.metrics()` for aggregate counts. No telemetry is sent.

- `dispatchMs` runs from the DOM timestamp or available controller sample to the device adapter. When the controller provides no reliable timestamp its first observation supplies the start time.
- `pollMs` measures the remaining wait until sampling. Neither duration includes the simulation step or time until display.
- `budgetMs` is the applied deadline. The sum of dispatch and poll age determines expiry.
- `CONTROLS_PORT=4199 python tests/controls/latency.py` observes trusted input through the release ABI with local preview on port 4199. Optionally set `CONTROLS_FIXTURE_PORT=5173` with a Vite development server on 5173 for a separate touch control sample. Use `CONTROLS_DEV=1 CONTROLS_PORT=5173` to compare the module's own results against the ABI on that development server.
- `CONTROLS_PORT=4199 python tests/controls/clocks.py` injects synthetic clock domains for compatibility. Keep this separate from latency tests.

## Verification

After `npm run release`, run `node tests/controls/keyboard.mjs`. It starts a local production preview, checks the keyboard cue through touch attachment and cancellation, then follows a serve, an aimed Drive, an expired Loop and a fresh Block into the real WASM step. The rally probes use controlled event timestamps to test ordering and deadlines. Use the separate latency probe above for unscheduled input.

Use `npm ci`, `npm test`, `npm run build`. With `npm run dev`, visit `/tests/controls/fixture.html` or run `python tests/controls/browser.py` with Python Playwright and system Chromium. The fixture displays the module command and counts single-step edges. Controller tests use synthetic readings. Physical controller latency remains unmeasured.

After `npm run release`, run `node tests/controls/padRecovery.mjs` for a two-controller exercise in the actual exhibition. It checks diagonal movement, slot reuse, blocked access, status messages and pulse timing against native paddle events. Set `CAPTURE` to a path prefix outside the repository for Chromium screenshots. Both the controller and motor are virtual.

On a complete engine build, run `npm run release`, start `npm run preview -- --port 4199`, then run `python tests/controls/entry.py`. Set `CONTROLS_PORT` for another port. Enable any of these checks with a value of 1.

| Variable | Additional browser check |
| --- | --- |
| CONTROLS_CONTEXT | Lose and restore WebGL during a held service |
| CONTROLS_PAD | Simultaneous stick, trigger and Serve release on the second pad |
| DROP_FRAMES | Skip 100 ms after keyboard release and 450 ms after the gamepad edge with CONTROLS_PAD enabled |
| CONTROLS_MIXED | A keyboard command wins over an older controller reading |
| CONTROLS_TAP | Left-hand placement and one-time consumption of a modifier |
| CONTROLS_TOUCH | Move with a secondary spin contact, drag Place and serve through WASM at 480×270 |
| CONTROLS_SPIN | Compare held and tapped signed spin at native service contact |
| CONTROLS_RALLY | Activate all six buttons before frames and compare command values on the next tick |

Run `node tests/controls/depth.mjs` separately for matched serve pairs. Set `CONTROLS_REQUIRE_REVERSAL=1` to require opposite rotation in that diagnostic or in the CONTROLS_SPIN browser check. These probes observe actual native outcomes. Frame-aligned clicks exercise the command path and exclude real device and display latency.

### Iteration 1

Baseline lacked player input. Added the three device paths, explicit shot profiles and the v1 command adapter. Seven Vitest cases passed, including a 2 ms strike sampled at 240 Hz, cancellation, timing, service and pad reconnection. Strict build passed. Chromium at 320 by 568 passed keyboard placement, text entry exclusion, touch push, service and width checks. Next investigate lost or misdirected placement in touch accessibility mode and inspect multi-pointer gestures.

### Iteration 2

At e0f591b a 320 by 568 Chromium viewport constrained a Smash drag to the lower right to (0.591, 0.529). Single-press touch could only hit centre, and had no separate spin trim. Projected circular aim onto the table rectangle, scaled thumb travel near edges, added Back/Base/Top and provided a persistent Place pad in press mode. A two-finger Chromium gesture now reached (0.88, 0.88) with +0.48 spin. Left-handed press mode reached (-0.88, -0.866) at power 0.51. Eight Vitest cases and the build passed. Both fingers lifted together produced zero movement on the strike step. Next inspect whether movement and buttons survive rapid transitions in a single device sample.

### Iteration 3

At b78e5c2 four failing regressions showed lost d-pad placement on same-poll press and release, a lost Loop when slot 0 reconnected, and phantom spin from a remapped trigger. Resolve modifiers before shots, stay with the current controller and reserve remapped triggers. Support swapped stick axes and inverted Y via `axes`. Releasing both touch fingers ends movement, as intended. Fourteen Vitest cases passed, including exactly 200 strokes over 1,000 noisy samples. Build and Chromium fixture passed. A simulated navigator gamepad produced (0.88, -0.88) aim on simultaneous Loop and d-pad. Next inspect stale strokes across focus and phase boundaries.

### Iteration 4

At c8aaa76, transferring focus into text entry during a backswing and cycling through ready during another produced two unintended shots. The invalid Loop leaked 0.82 spin during ready. Cancel keyboard input on interactive focus, reject invalid preparations and suspend devices outside playable phases. Chromium now recorded zero unintended shots across both transitions and a point break, zero invalid Loop power and spin, and restored the touch panel on return. Fifteen Vitest cases, build and browser suite passed. Next measure delivery of short releases and expiry under irregular frame pacing.

### Iteration 5

At 9465ad3 a synthetic 180 ms controller hold sampled irregularly registered 0.72 power instead of 0.64, and a 170 ms old release fired. Use hardware sample timestamps if newer than the last poll and no later than the current one. Preserve the newest strike across sources. `metrics()` returns delivered, expired and superseded counts plus last and maximum delivered event age. The measure ends at input sampling. Controller timestamps indicate latest reading, so the exact physical button time can be earlier.

Both regressions now pass. All 3,000 synthetic 2 ms keyboard taps delivered once on the first available step at simulated 30, 60, 90, 120, 144 and 240 Hz. Twenty Vitest cases, frontend build and Chromium suite passed. Next inspect the real application loop when integrated and verify command semantics against the engine.

### Iteration 6

A private composite of public branches exposed 60 movement ticks and one serve from a simulated pad while the UI menu was open at 9ca3274. Suspend input on dialog focus, clear device preparation and reconnect on exit. The same browser path now records zero movement or service from menu navigation. Twenty tests, build and fixture passed.

Cross-branch check with architecture f2385f6, engine 7359e64, ball c132d71, paddle 8ab9d6e, biomechanics 4038959, opponent 3bd7d2a, match fe59ce4 and UI 592f919. Emscripten 4.0.10 release passed. Run `npm run preview -- --host 127.0.0.1 --port 4199` on a compatible release, then `python tests/controls/entry.py`. The observer forwards original arguments to the real Wasm step and reads its output. In Chromium, D moved the player from X 0 to +0.557 m. Aimed backspin service produced one edge and entered rally. An earlier run missed service, two instrumented repeats passed with 33.9 and 31.8 ms event-to-step ages. Next stress delayed frames and distinguish slow service initiation from time-sensitive rally input.

### Iteration 7

The integration test with `DROP_FRAMES=1` reproduced missing service at 111.4 ms after Space release. Keep the 75 ms rally limit, and give pre-toss initiation a separate 250 ms limit via `serveBufferMs`. Focus loss, phase invalidation and supersession still cancel. With UI b8c4ac7 in the same composite, delayed and normal entry runs each produced exactly one backspin serve in Wasm at ages 103.5 ms and 42.4 ms respectively. Twenty-seven Vitest cases passed, including deadline boundaries and rejection of the equivalent delayed rally strike. Build and Chromium fixture passed. Next profile the steady 240 Hz polling path and test event timing under repeated unchanged inputs.

### Iteration 8

At ea9db28 changing a sampled movement vector altered the next tick. Cache unchanged axes internally and return isolated snapshots, including at release. Repeat `python tests/controls/poll.py` against Vite. Across two Chromium runs, median idle computation dropped from 0.447–0.583 to 0.230–0.270 microseconds per synthetic poll. Movement timings overlapped and checksums matched. This excludes OS and display latency.

28 unit tests, build and fixture passed. Updated isolated overlay to architecture cd4afab and engine cb1ad35. 34 tests, release and browser passed with the new paused loop. Space reached serve at tick 132, paddle at 227, CPU return at 438 and CPU point at 661 with no human return. A separate 90-service test found all 45 deep/short pairs produced identical events. The engine consumes aimX but currently ignores aimZ. Next quantify depth control and coordinate any engine-side changes with architecture.

### Iteration 9

With engine 5343ce6 and UI 5a2ee3a, the same signed aimZ inputs still left serve depth unchanged. Added bounded manual effort adjustment alongside aimZ. Neutral aim preserves existing behavior and depthPower 0 opts out. No changes to contact, ball trajectory, authority or timing. Run `node tests/controls/depth.mjs` after an integrated release. Across three lateral aims, three spin settings and five hold lengths, deep placement moved the far-side bounce farther from the net in 45 of 45 paired serves, previously zero. Median separation 0.0473 m. These measurements use seed 0 and the starting stance. Review this coefficient again if native aimZ handling changes.

29 controls tests, 35 isolated composite tests, both builds, Chromium fixture and integrated movement, pause and serve checks passed. Next assess one-handed aiming and cancellation when keys change near release.

### Iteration 10

Lifting the two diagonal aim buttons 10 and 4 ms before Drive at 0dfea3a produced centre placement. Remember the released chord for one stroke with configurable hold time. Preserve live movement, allow immediate reversal and add an explicit cancel action. Verified (-0.88, 0.88) at the same timing, one-handed aim at 755 ms with 1,000 ms configured, strict mode and a cancelled Push in Chromium. 33 controls and 39 composite tests passed, both builds passed, 45/45 depth pairs still ordered, integrated Chromium paused and resumed before one legal service command. Next examine touch cancellation and interference with the HUD in landscape.

### Iteration 11

On the assembled 3D court at a4facae the shot panel covered the right side of the table and the red athlete. Moved the spin row to the movement side in landscape, narrowed the shot grid and respected horizontal safe areas. Inspected Chromium at 568×320, 640×360 and 390×844. In the two landscape views the first shot column now starts at X 446 and 504 respectively, previously 304 and 376. Table and players were visible at ready. The 24 layout checks in `python tests/controls/layout.py` passed including left-handed and single-press modes, minimum 44 px targets and a clear centre 40% strip in landscape. 33 tests and build passed. A concurrent browser smoke missed a Push during software rendering, the isolated rerun passed. Next improve spin legibility and cues without expanding touch bounds.

Local review overlay used architecture 09a1d75, UI 21611aa, engine 5343ce6 and the current animation, render, lighting, arena, character, material, cloth and broadcast modules. No screenshots or third-party assets are included here.

### Iteration 12

At 29147e0 the spin and shot rows were distinguished mainly by position and a dark fill. Added directional vector symbols, grouped accessibility labels, a bright selected state and focus outlines. Inspected the real 568×320 and 390×844 WebGL views. Spin direction and the selected base setting were visible above the pad or shot group without expanding it. 33 tests, build, 24 layout checks and isolated Chromium passed including exactly one selected spin before and after tapping Topspin. Running two browser jobs together again missed a timing-sensitive release. Next verify active drag feedback and cancellation with isolated browser tests.

### Iteration 13

The previous movement text obscured small deflections. Show cardinal ticks and replace the idle label with a high-contrast thumb marker while held. In the 568×320 assembled WebGL view, an upper-right deflection showed the marker at that heading and the blue player displaced from ready. The browser fixture confirmed negative X below -0.5 for left thumb input, restored the label on release, and preserved a simultaneous shot. All 24 layouts, 33 tests and build passed. Next expose placement on the held shot surface.

### Iteration 14

A held button previously indicated only selection. It now displays a marker for the player's drag inside the button. This indicates raw finger intent, independent of the ball. Verified upper-right Serve drag on the real 568×320 court and lower-right two-finger Smash in the fixture. Both marker coordinates exceeded 80% on the lower-right drag and the marker disappeared on release. All 33 tests, build, 24 layouts and browser checks passed. Next verify touch abort and recovery.

### Iteration 15

A committed thumb could not deliberately abort a backswing. In release mode slide inward beyond 2.5 times aim travel until Cancel appears and lift, or slide back to resume aiming. Inspected the red Cancel state on the 568×320 WebGL court. Chromium confirmed no extra strike on abort, then exactly one subsequent two-finger Smash. 33 tests, build, 24 layouts and browser checks passed. Next verify the integrated main build after review, including touch placement and native depth behavior.

### Iteration 16

In the full release composite, Chromium delivered a Serve tap 546 ms after the physical edge. It exceeded the host's 400 ms service buffer before the input handler could run. Allow up to 600 ms of extra dispatch delay for a stationary keyboard or touch toss, disabled with zero service buffer. Original edge times still determine charge, priority and reported latency. Rally expiry and gamepad timing remain unchanged. With this change a 522.6 ms delayed touch produced exactly one service at 0.213 power with -1 spin and entered rally. A simulated gamepad also served once with -0.88 aimX. 35 tests, build, isolated browser and all 24 layouts passed.

The 25-branch overlay at da9f0bd used architecture 48e0af8, engine 9d2f01a and UI 0738c5b. Standard suite passed 363 with one skipped and release built. The separate release-only QA fixture bypassed player controls and reported a 0.07805 m near-side grip error at tick 568 with animation f27b800 and characters f4901b0. Next retest merged main and monitor native aimZ support.

### Iteration 17 · Service reliability, cycle 2

Synced the department branch through verified main cf14115, preserving the queued release fix from 00ff41a. Before the new guard, a Space pair created immediately before a modal opened and dispatched upon dismissal produced one stale serve. Track the latest resumption time and reject older physical edges, including touch, without consuming their defaults. The fixture now produces zero. The full game rejected the stale pair and accepted exactly one fresh aimed toss into rally, observed age 148.8 ms. Run `CONTROLS_PORT=4299 python tests/controls/entry.py` against an assembled release. Standard main tests passed 157 with one release-only skip. Build and Chromium fixture passed. Next examine keyboard to touch modality switches and mixed input under player focus.

### Iteration 18 · Service reliability, cycle 3

At 82be139, a Topspin tap left focus on that button. Space activated the modifier again and produced zero serves in both the fixture and full game. Prevent pointer selection from taking gameplay focus. Keyboard and assistive activations retain button focus. The fixture and full game each produced one service after the fix. The real Wasm call had spin +1 and entered rally. The fixture verified -1 for Backspin and that Enter preserves keyboard focus on Base. 36 controls tests, build and Chromium passed. Next inspect held gamepad navigation when resuming play.

### Iteration 19 · Service reliability, cycle 4

At 38b8183, held gamepad inputs on menu dismissal reached the full Wasm engine as movement -1, aimZ -0.88 and spin -0.4. Movement carried the player to X -0.774 m after returning the stick to centre. Sample the controller on resume and suppress held controls independently until neutral. The same browser sequence stayed at X 0 with neutral commands, then a new rightward move and RB produced one serve. The fixture confirmed immediate use of the other stick, then rearmed the first after centring. 37 controls tests, build and Chromium passed. Next check near-simultaneous mixed input on service and expired retries.

### Iteration 20 · Service reliability, cycle 5

At 141755a an accidental Drive during a held service erased charge and yielded no service in the integrated game. Two new unit regressions failed for press and release modes. Filter shot choices before replacing legal strokes and refresh eligibility from the post-step phase. Both regressions now pass. The integrated Chromium test at port 4299 observed an active backswing through the illegal press, then one aimed service entered rally at tick 477. Event age was 162.5 ms. The earlier pre-menu pair was rejected. All 45 depth pairs retained their ordering. On cf14115 plus controls, 160 tests passed and one release-only test was skipped. Both builds, fixture and 24 layouts passed. Next check for input timing and shot-selection regressions as native and UI revisions arrive.

### Iteration 21 · Service reliability, cycle 6

At d9811f3, a simulated gamepad prepared (-0.88, -0.88) placement in the full game but released at (0, 0) when the right stick and RB returned to neutral in one reading. Apply the existing one-shot aimHoldMs grace to the aim stick. The identical Chromium path now delivered (-0.88, -0.88) to Wasm at tick 113 and entered rally. Live movement does not latch. Reversal, expiry, strict mode, disconnect, 41 controls tests and both builds passed.

Engine e7eff58 now consumes aimZ directly. With architecture 358745b, the 45 serve pairs retained correct ordering, median separation 0.3915 m with input trim. In a seed-0 CPU return sweep using the same 405 attempts per stroke, default trim yielded 74 Drive, 86 Push, 88 Block, 76 Loop and 75 Smash far-side landings. Disabling trim gave 75, 85, 86, 76 and 74. No automatic contact was added. Next verify simultaneous trigger spin release and analog noise.

### Iteration 22 · Service reliability, cycle 7

At 959a202 a simultaneous LT and RB release cancelled the requested -1 spin at the step boundary. A 3% resting trigger also produced unintended trim. Rescale each analog trigger above a configurable 5% dead zone and remember a released modifier briefly while a stroke is held. On the integrated game, `CONTROLS_PAD=1 CONTROLS_PORT=4299 python tests/controls/entry.py` verified one keyboard serve after the menu and one simulated gamepad serve with both axes -0.88 and spin -1 when three controls released together. 43 controls tests passed including strict mode, expiry, noise and no carry to the next stroke. Both builds passed. Next check analog precision and release under cross-device interference.

### Iteration 23 · Service reliability, cycle 8

At 4590d3b, six of 24 release permutations for Precision, Left, Deep and Serve lost precision. An integrated keyboard test prepared -0.44 lateral aim but served at -0.88 when Shift lifted first. Include precision release in the one-shot grace for held shots. All 24 permutations now match. Early intentional release still restores full effort and changing direction supersedes the retained chord. The full game kept -0.44 at tick 153 on release. All 45 controls tests and both builds passed. Next examine stale charge on WebGL context restoration.

### Iteration 24 · Service reliability, cycle 9

At 0766b14, losing WebGL context mid-service left the panel active. On restoration, the old 0.76 preparation survived and releasing Space started an unintended rally. Include context loss in the same suspension rules as menu and blur. The integrated game with engine d27f091 and architecture 1d85306 passed `CONTROLS_CONTEXT=1 CONTROLS_PORT=4299 python tests/controls/entry.py` using the browser's WEBGL_lose_context extension. The old charge cleared, the touch panel hid, and only a new deliberate service entered rally at tick 709. 45 controls tests, build, fixture, 24 layouts, release and the 45-pair depth test passed. Next inspect rapid device switching and controller fallback when a pad is idle.

### Iteration 25 · Service reliability, cycle 10

At 6d426f4 a connected idle pad in slot zero suppressed an entire slot-one service in the integrated game. Read the first deliberate transition after a neutral observation when the selected controller is idle. Preserve held-button ownership through release and respect explicit slot selection. The two-pad fixture now uses independent arrays for both devices. All 47 controls tests and both TypeScript builds passed. Chromium with CONTROLS_PAD=1 and CONTROLS_CONTEXT=1 sent exactly one keyboard serve after context recovery and a second-slot service with aim (-0.88, -0.88) and spin -1 in the separate gamepad run. The UI menu's first-controller policy remains outside gameplay controls. Next check handoff during a queued event and analog input across suspension.

### Iteration 26 · Service reliability, cycle 11

At 770e57e two equally pressed triggers masked one another when the menu closed. Releasing one leaked +0.4 spin to the engine without a new pull. Rearm both independently at the configured dead zone. In Chromium with the real Wasm release, the same sequence now sent zero. One legal keyboard serve and one slot-one gamepad serve reached rally with spin -1 in separate runs. Both release orders, independent fresh pulls, all 48 controls tests and both builds passed. Next measure whether the signed service command yields distinct spin directions at native contact.

### Iteration 27 · Service reliability, cycle 12

The previous real-engine diagnostic compared only longitudinal depth and left targeting fields held after release. Use the app decoder, send a single command followed by neutral steps, and measure post-paddle spin, lateral placement and depth for 135 trials. Run `node tests/controls/depth.mjs` in the assembled release. With engine 5026727 and architecture 1d85306, all 45 matched pairs per axis responded in order. Median separation was 0.3924 m depth, 0.6133 m lateral and 56.86 rad/s X rotation. In 0/45 cases did the -1 and +1 commands reverse rotation direction. `CONTROLS_REQUIRE_REVERSAL=1` reproduces that native limitation. At neutral aim and 180 ms, rotation was -51.93, -80.74 and -109.54 rad/s. Communicate to the engine team via the integration report. The release and Chromium keyboard, menu and second-slot entry checks passed. Next evaluate timing arbitration for mixed keyboard and polled gamepad input.

### Iteration 28 · Service reliability, cycle 13

At 37d820c, the browser polled an older RB press after a newer Space press. Releasing the keyboard left the serve waiting for the controller. Four regressions failed for preparation, queued release and cancellation. Compare physical edge timestamps for new shot decisions and cancellations as well as releases. The same mixed-input sequence now served once on keyboard release at tick 97, and the older pad release emitted no second edge. Run `CONTROLS_MIXED=1` with the entry check to exercise this sequence. 52 controls tests and both builds passed. Next investigate the simultaneous cancel and service chord in a single controller snapshot.

### Iteration 29 · Service reliability, cycle 14

At b62102d a simultaneous RB and right-stick click in Chromium prepared power 0.76 and entered rally at tick 113. Both press and release tests failed. Process cancellation last within one gamepad reading so simultaneous shot decisions are discarded. Identical full-game input now prepared at zero and delivered no serve. Remapped button orders, footwork, rearming, all 54 controls tests and both builds passed. Next examine live input transitions on touchscreen-equipped computers.

### Iteration 30 · Service reliability, cycle 15

At 156680e the full game detected a new coarse input device but still displayed zero touch panels. Listen for capability changes in auto mode and tear down only the detached touch channel. With a Chromium device switch, the panel count now followed 0 → 1 → 0 → 1. Detachment during a 0.76 serve cleared the charge without serving. Reattachment enabled exactly one fresh service into rally at tick 869. Inspected the actual WebGL court at 568×320 while holding the touch service. The fixture passed repeated switches during a held keyboard stroke and forced-off mode. Both builds and 54 controls tests passed. Next inspect orientation changes during a prepared service.

### Iteration 31 · Device accessibility, cycle 1

At 0aa1013 a captured Serve survived moving the shot panel from landscape to portrait. The release committed a full-power serve at tick 481 using a stale pointer origin. End in-progress gestures when the layout flips, retain explicit spin selection and check layout before pointer transitions. The Chromium fixture went from a stuck shot to a clean release, and Topspin was retained. In both the existing integrated release and the composite built on 042ec63 with engine a7753ba, AI b671ec5 and UI 7c77a6b, the same 568×320 to 320×568 change cleared power from 0.76 to zero. The real Wasm engine observed no serve. Inspected the actual portrait court with an unpressed Serve button. Both builds and 54 controls tests passed. Next check whether the one-handed and left-handed options are reachable from the game entry point.

### Iteration 32 · Device accessibility, cycle 2

At c4a744e left-hand layout and single-press mode required editing application code. The game ignored the query, showed no Place surface and served only on release. Add two opt-in URL settings and retain explicit host overrides. At 568×320 the left-hand mode moved Serve from X 446 to X 4. A separate 640×360 Chromium tap 5 px inside Place activated Backspin instead of aiming. Make Place a native button. After the change the identical tap gave aim (-0.88, -0.753) and spin 0 on the real Wasm service, and keyup gave no duplicate. Inspected both landscape renders and selected spin. 57 controls tests, builds, browser and 24 layouts passed. The fixture now waits for menu dismissal before the fresh axis change after an intermittent resume timing failure. Next address a tapped modifier returning spin zero after a one-handed Q then Space sequence.

### Iteration 33 · Device accessibility, cycle 3

At 65cc1e2 sequential Q then Space served with spin 0 in Chromium and three new unit cases failed. Allow a tap-mode spin choice to survive release for the configured one-shot aim window. Retain the existing active-backswing rule in release mode. At 042ec63 plus engine a7753ba the entry test with CONTROLS_TAP=1 and CONTROLS_SPIN=1 verified keyboard, touch and signed commands. Full holds produced no service before release and one service on release. Outgoing X rotation was -53.18 / -110.80 rad/s at full charge and -51.79 / -109.40 for sequential tap. Both signs were delivered to Wasm in both modes, but actual rotation retained one sign. Use CONTROLS_REQUIRE_REVERSAL=1 to enforce direction when testing a new engine. All 66 controls tests and builds passed. Next verify releasing a modifier already used in tap mode cannot preselect it for another stroke.

### Iteration 34 · Device accessibility, cycle 4

At 7393ebc releasing a used directional chord selected it again. The next neutral Drive arrived in Wasm with aimX 0.88 and spin 0.66. In a synthetic controller sequence through the full Chromium game, mark the direction and spin as used once a button commits and rearm on a fresh gesture. Preserve a distinct tap-mode peak pressure across the trigger spring return. At tick 33 the service kept 0.88 and +1. The Drive at tick 38 now received aimX 0 and spin 0.26. The three regressions for keyboard, gamepad and decaying pressure now pass, 69 controls tests and both builds passed. Next review placement feedback in the actual one-handed layout where the neutral dot obscures the label.

### Iteration 35 · Device accessibility, cycle 5

At 94aaaef both 640×360 and 320×568 browser captures showed the neutral marker over the word Place, and marker coordinates used raw tap position. Show the label at neutral and use a crosshair with the selected target after dead zone, response and margin when active. Attach a text description for assistive technology. The same landscape touch gave aim (0.555, -0.568) in Wasm and a marker at (72.19%, 28.40%) on the 80% by 76% crosshair. Checked the actual landscape and portrait courts in both states. The browser asserted coordinate error below 0.001 percentage point, neutral reset and descriptions. 24 layout checks, 69 controls tests and both builds passed. Next check keyboard navigation on the placement button and retained accessibility preferences across inputs.

### Iteration 36 · Device accessibility, cycle 6

At f3df3d7 the focused Place button ignored arrows and the focused service had (0, 0) placement. Support bounded adjustments by thirds of the available span, Home reset, and keyboard shortcut metadata on the target control. On main 0b0176b with the local controls, engine a7753ba and AI b671ec5 the same two Left and two Up presses sent (-0.802, -0.802) through Wasm. Focused Enter on Serve kept that placement at tick 453. Inspected the 640×360 court, visible focus outline and target. Home, no accidental strokes, the fixture, 69 controls tests and both builds passed. Next prevent key repeat on a focused shot activating multiple strokes.

### Iteration 37 · Device accessibility, cycle 7

At f305b63 one Enter hold on a focused Drive produced seven swings over seven repeat samples in the Chromium fixture. Suppress repeated Enter and Space activations while retaining a new press and pointerless activation. Seven keydowns now give one stroke and a new press gives a second. In the integrated game with render=low, four Enter events produced exactly one click with the three repeat defaults prevented. Under software WebGL this click was 543.9 ms old at the next step, so the 75 ms rally deadline discarded it. The same zero-edge result occurred before and after the change on the default tier. Browser fixture, 69 controls tests and both builds passed. Next measure command delivery for a normal-latency browser event alongside the stale case without lengthening the deadline.

### Iteration 38 · Device accessibility, cycle 8

Prior entry coverage checked service but could not distinguish a stale Drive from an incorrectly mapped one. Added a browser path that activates the six production controls from frame callbacks and validates their signed spin, power and edge flags against actual Wasm calls. With CONTROLS_RALLY=1 on 0b0176b plus the same unmerged engine, AI and controls, all six arrived exactly once on the following tick. Delays were 0.9, 0.4, 0.1, 0.2, 0.4 and 0.3 ms in the checked run. This measures frame-aligned DOM activation only. The previously observed 543.9 ms stale command remains discarded. No change to rally timing or contact outcomes. Next check physical hold duration via focused keyboard buttons and revalidate the integration suite.

### Iteration 39 · Device accessibility, cycle 9

At e360ee3 focusing Serve and holding Enter tossed immediately at power 0.2128 in the actual browser game. Handle physical activation keydown and keyup separately in hold mode. Abort when focus moves, keep tap mode and support pointerless activation without key events. The same game showed a highlighted Serve control and the Release prompt at 0.76 while the ball stayed at ready. One service entered rally at tick 321 on Enter release. Browser checks passed both Enter and Space, repeats, focus loss and a direct assistive click. 69 controls tests and both builds passed. Next check all accessibility scenarios together against the current release and investigate any interaction failures.

### Iteration 40 · Device accessibility, cycle 10

At c936958 the integrated game received aimX 0.0242 after a full-stick selection returned to centre over several readings. Preserve the selected target for an inward movement lasting up to 50 ms in tap mode. A turn, renewed pressure, pause at a smaller value or cancellation overrides the selection. The same simulated controller sequence delivered aimX 0.88 at tick 42, only on an explicit Serve. Four previously failing cardinal and diagonal cases plus reversal, turn, settling and cancellation passed. Both builds and 77 controls tests passed. The complete entry test now includes the spring trajectory. Next verify this across the full build and test dropped-frame behavior during active rallies.

### Iteration 41 · Device accessibility, cycle 11

At 3aed1c3 a 457.5 ms browser gap discarded an otherwise valid gamepad serve because the reader passed only its physical timestamp. Forward the actual poll time separately, matching the existing bounded keyboard and touch allowance for a stationary toss. The same release was accepted once after 458.9 ms. With DROP_FRAMES=1 and CONTROLS_PAD=1 the full service retained (-0.88, -0.88) aim and -1 spin after 467.6 ms. Tests reject a 1001 ms serve and 76 ms rally delay while retaining physical charge and age. Both builds and 81 controls tests passed. Next check pressure-only activation on an adapted controller when another pad is idle.

### Iteration 42 · Device accessibility, cycle 12

At 77e5978 a second controller reporting pressure 0.8 without a pressed bit never prepared a service. A button already held on connection could instead become a false service after moving the stick. Apply the same pressure threshold to both handoff and activation. Both regressions passed with hysteresis 0.6 to activate, 0.4 to release. The same browser sequence now prepared at 0.76 and sent one service to the actual Wasm engine at tick 113. All 83 controls tests and both builds passed. Next inspect sustained controller intent on connection loss and reconnection with an idle pad still present.

### Iteration 43 · Device accessibility, cycle 13

At cca80a7 a held Serve was released by replacing its device with an identical neutral one between polls. The real browser engine emitted a 0.76 serve at tick 113. Listen for gamepaddisconnected on the owning window, discard the unplugged device and remove the listener on teardown. The same Chromium sequence now emitted no serve. The idle-device test preserved an active Loop, and the active-device test preserved keyboard movement and a fresh service. Both builds and 85 controls tests passed. Next run the complete replacement and drop-frame path together and check compatibility against the integrating branch.

### Integrated checkpoint after PR #32

The 13 device accessibility cycles stayed local while the service candidate was under review. After merge 29122a8, synchronized this branch onto main 4e8b6e6 and published the 13 cycles through ee3871a. Above references use the GitHub commit IDs after synchronization. These builds now include the engine and opponent directly. The branch release built with Emscripten 4.0.10 and ran 135 services in the actual game module. The 45 matched pairs per axis retained a median 0.3924 m depth difference, 0.6133 m lateral difference and 56.86 rad/s spin difference. Opposite service rotation is still unresolved in the native solver. The explicit reversal assertion is available for the engine team. See the pull request for exact-head browser and suite results.

### Iteration 44 · Browser timing, cycle 1

The frame-aligned check verifies command mapping but cannot quantify delivery during software rendering stalls. Run `CONTROLS_PORT=4599 python tests/controls/latency.py` against a local game release. Capture browser-trusted key and touch edges, then forward the original engine command and observe the actual next tick. No requestAnimationFrame interception, forced success or artificial event time is used. In an initial keyboard run on 568da9a, six of eight rally releases reached Wasm. The two missed events spent 210.2 and 205.7 ms in dispatch and at most 0.9 ms before the next step after receipt. The checked probe repeated with 9/10 keyboard deliveries and median dispatch 1.4 ms. Touch gave 0/2 rally deliveries with median dispatch 628.5 ms and median post-receipt wait 1.0 ms. One further touch occurred in ready after the point and was excluded. All outcomes use SwiftShader and Playwright, not physical device measurements. Next remove per-shot locator actionability overhead and measure browser down and up timestamps alongside actual command power.

### Iteration 45 · Browser timing, cycle 2

The first probe used repeated role lookups and did not check the power delivered after a delayed press. Read touch target coordinates once, issue direct Playwright touchscreen taps, pair trusted press and release timestamps, and verify each delivered command against the shot profile and physical hold interval. A tap hitting a disappeared button at the point break is recorded separately and must not produce a command. Across two 640×360 SwiftShader trials all delivered powers and spins matched. Default tier measured 10/10 keyboard and 0/8 touch rally deliveries. CONTROLS_LOW=1 measured 8/10 and 0/6. Median touch dispatch was 479.2 and 623.0 ms, followed by 0.7 ms to the next step in both runs. This small sample cannot rank the render tiers or predict physical-device performance. Next correlate queue delay with observed long tasks before changing any handling.

### Iteration 46 · Browser timing, cycle 3

Timing alone did not distinguish waiting on long browser tasks from waiting on input processing. The natural probe now collects buffered PerformanceObserver intervals and clips overlap to the physical release to browser listener interval. On the default SwiftShader release 3,874.3 of 3,898.3 ms (99.4%) of touch wait overlapped long tasks. Six rally taps expired, median dispatch 521.4 ms and poll 0.7 ms. All ten keyboard commands reached the ABI, 0 of 26.2 ms launch wait overlapped long tasks. Correlation does not identify a particular renderer or extrapolate to hardware. Next expose expired strike timing within the module, where the delivered-only age counters previously concealed those delays.

### Iteration 47 · Browser timing, cycle 4

Existing counters showed only the age of successful commands, so delayed touch releases were invisible. PlayerInput.timing() and readInputTiming(canvas) now return a detached last poll result with source, shot, delivery or expiry, dispatch delay, subsequent poll delay and budget. Neither user identifiers nor raw input history are retained. Disposal clears access. No buffer, spin or charge rule changed.

87 controls tests and the release frontend build passed. The Vite fixture verified lookup and disposal, including hot-reloaded module URLs. CONTROLS_DEV=1 CONTROLS_PORT=5174 python tests/controls/latency.py compared 16 valid-phase decisions against actual Wasm calls on the running Vite game, including all six expired touch returns and six delivered keyboard returns out of seven. Concurrent software rendering during this correctness check precludes comparing absolute performance to prior runs. Next check mismatched event clock domains without refreshing stale timestamps.

### Iteration 48 · Browser timing, cycle 5

At e10fd17 a future timestamp followed by an epoch-millisecond keyboard serve produced no service on the real release. The ordering watermark could jump beyond the session. Keyboard and touch now convert epoch time against the document's timeOrigin and reject mismatched clocks before recording the decision. Invalid releases clear held input. No stale edge is reset to the current clock.

The synthetic clock regression CONTROLS_PORT=4599 python tests/controls/clocks.py produced one serve each from the keyboard and a focused touch button with power 0.4864 for a 180 ms hold. Both timebases kept the 75/76 ms rally boundary. 89 controls tests and the frontend build passed. One fixture run missed the final Drive after touch emulation changed. Both subsequent runs passed, and an independent fixture accepted 2,800 trusted sequential keyboard events with no future timestamps. The isolated missed fixture edge remains unexplained. Next attribute browser delays to measured long animation frames and compare touch dispatch without WebGL.

### Iteration 49 · Browser timing, cycle 6

Long tasks alone cannot attribute software delays to rendering code. The probe now separately intersects long animation frames, their reported requestAnimationFrame scripts and long tasks with the dispatch interval. Set CONTROLS_FIXTURE_PORT=5174 to finish the actual release test with the same touch path on a Vite fixture without WebGL.

On the 3310a93 release eight of eight rally taps expired, with a median 523.5 ms dispatch wait and 0.8 ms subsequent poll wait. Of 4,737.4 total ms spent in dispatch, 4,661.3 ms overlapped long tasks but just 64.2 ms overlapped reported long animation frames, with no measured animation callback overlap. Six of eight keyboard rally releases reached Wasm. The fixture recorded nine of ten strokes at a median dispatch of 26.7 ms. These browser entries are partial and do not prove where the delay originated. Next isolate the missing fixture event and distinguish a time budget expiry from an event dropped before reaching the handler.

### Iteration 50 · Browser timing, cycle 7

In four fixture runs 118/120 taps reached the displayed count. Two dispatch plus poll waits totalled 94 and 75.6 ms, over the 75 ms deadline. Some earlier DOM reads had also raced valid pending strokes. The probe now waits on the fixture's actual delivered, expired and superseded counts, matches every individual deadline decision and verifies the UI count against deliveries. The follow-up fixture accounted for all ten taps, all delivered, with median dispatch 14.4 ms. On the release seven of seven touch returns expired, while eight of ten keyboard returns reached Wasm. The type check and 89 controls tests passed. Added reproduction instructions and measurement boundaries. Next remove synchronous layout from tap-mode activation and measure adapter receipt before gesture handling.

### Iteration 51 · Browser timing, cycle 8

At dcd0f5c all 30 press-mode Drive taps read clientWidth. Recorded receipt trailed window capture by a median 0.3 ms and maximum 3.6 ms because it followed gesture setup. Read the clock at adapter entry for keyboard and touch, skip unused placement geometry for tap mode and measure width before visual mutation in hold mode. No expiry or charge rule changed. On repeat, width reads fell to zero and capture-to-recorded-receipt gaps measured 0 ms median and 0.2 ms maximum at browser clock precision. These figures measure the timestamp boundary, not total handler duration.

The fixture now checks for the absence of the layout read. It passed, as did 89 controls tests and the production frontend build. CONTROLS_PORT=4599 CONTROLS_TAP=1 python tests/controls/entry.py passed keyboard movement, pause, service, touch placement (-0.88, -0.753), sequential gamepad selection, modifier clearing and focused Enter through the real WebAssembly release. Next check the complete candidate across touch, keyboard and gamepad on the current integrated main and publish once the previous review is complete.

### Iteration 52 · Browser timing, cycle 9

The native depth grid previously covered only keyboard commands with immediate receipt. It now compares all eight ABI fields against touch and simulated gamepad commands received 450 ms after the relevant physical release. Zero-duration holds are tested on touch only, since two controller polls cannot observe different states simultaneously. The Vite diagnostic has an independent cache so that running it alongside development checks does not invalidate optimized modules.

All 243 delayed commands matched and none replayed. On a079f7d with this frontend, 45/45 pairs per axis were ordered, 0/45 reversed spin. Both synthetic clock cases again produced a single 0.4864 service. In an isolated release with only native/engine from e78884ff986789feaf004c05f377d8770b844ffe, all 243 commands matched and 45/45 pairs reversed actual spin. Measured median differences were 0.519 m depth, 0.620 m lateral and 134.66 rad/s spin. Browser Q / E services measured +25.94 / −110.80 rad/s on full holds and +26.39 / −109.40 on sequential taps. The engine branch was tested locally only. The preceding ef02024 release passed 676 tests with three skipped and matched native parity over 2,400 frames, 24 events and three points. Next verify all nine cycles on the next integrated revision after the previous PR is accepted.

### Browser timing integration

All nine published iterations are in studio/06-controls. On ded887e with the merged service implementation, the native grid on freshly built public/wasm ordered and reversed 45/45 spin pairs and matched all 243 delayed device commands. This supersedes the 0/45 limitation in the earlier integration sample. Run the frontend build after each native build before comparing the release in dist with the native trace.

### Iteration 53 · Browser timing, cycle 10

On b62b560 the expanded Chromium run saw exactly one correctly aimed service after lateral movement but failed a same-tick rally assertion. The merged core first plants a moving server. Record the separate authoritative toss event, require exactly one command and one toss, and check that the first rally tick matches the toss within 480 simulation steps. No input is retried. The optional signed spin assertion now requires all 45 matched pairs instead of allowing a single reversal. It rejected the earlier 0/45 engine and passed current main.

With DROP_FRAMES=1, CONTROLS_REQUIRE_REVERSAL=1 and all six entry scenarios enabled, the integrated production build accepted the deliberate command at tick 905 and tossed at tick 930 after 0.712 m movement. A 452 ms late controller sample served exactly once, keeping both axes at −0.88 and spin −1. Focused Enter, controller replacement, context recovery, mixed-device priority and sequential touch placement all passed. Held and sequential Q / E rotations were +25.94 / −110.80 and +26.39 / −109.40 rad/s. Six frame-aligned activations reached the next step in 0.2 to 5.2 ms. This is a mapping check, separate from the unscheduled latency probe. Main 956c56e and the integrated branch both produced 45/45 signed reversals, 243 delayed commands matched their reference, release tests passed 866 with three optional skips, and the native and release Wasm trace agreed across 2,400 frames, 29 events and two points. Next validate the published revision with CI and real uncued touch input.

### Iteration 54 · Touch availability, cycle 1

All six buttons claimed to be available in ready and rally. Reflect the same phase and server restriction already applied to commands in the touch surface, including remounting after a change of pointer capability. Unavailable shots retain their existing positions, expose aria-disabled and leave sequential keyboard navigation. No extra shot is created and an illegal choice cannot start an aiming gesture.

Inspected both ready and rally in the actual 640×360 Chromium WebAssembly game. Serve alone was enabled before toss and the five strokes alone were enabled during play, with subdued borders and text on unavailable actions. The updated focus test tabs backwards from Serve to Topspin so the last enabled button does not leave the document. The production frontend build, 89 controls tests and Chromium fixture passed. Next check whether tapping unavailable controls interferes with keyboard commands.

### Iteration 55 · Touch availability, cycle 2

A real touchscreen tap on unavailable Drive followed by Space left the game's keyboard focus on Drive. The service did not start. Pointer activation now prevents default focus before the permission check and clears a pointer-created button focus while keeping keyboard focus handling intact. The 640×360 ready and rally renders showed the previous white focus ring on Drive disappear. A repeat tap left focus on the document and Space entered rally with the expected five enabled shots. The browser fixture explicitly covers a disabled tap, with no accidental stroke. Build and fixture passed. Next verify held gestures through service-to-rally transitions and renewed keyboard control.

### Iteration 56 · Touch availability, cycle 3

The first two availability changes still stranded focus after a player charged Serve with Enter. In the current 956c56e game with the panel changes, the serve entered rally exactly once but the next D key produced no movement command. The 640×360 browser frame showed a white focus border around unavailable Serve. Release only the currently focused button when it becomes unavailable. The repeated live game reached one serve and a right-movement command. The focus border was gone and the player moved. The browser fixture now checks this keyboard path, and the live entry check covers it under CONTROLS_TAP. The frontend build, 89 controls tests and browser fixture passed. Next check a finger held on a shot across a change in phase.

### Iteration 57 · Touch availability, cycle 4

At 30f1ada, keeping a finger on Serve in tap mode left the held control occupied after the authoritative toss. Release the old gesture when it becomes ineligible and resynchronize movement, placement and selected spin. The three-contact browser fixture kept movement, Serve and Drive on different fingers across the phase transition. Drive retained aim (−0.88, −0.735) and +0.66 spin, with movement present while held and zero after the fingers lifted. No duplicate stroke followed. The production build, 89 tests and fixture passed.

Inspected 640×360 tap-mode rally frames. A real pointer hold on the live touch panel left no held button after the toss and no second service on lift. The successful after-frame used a mouse pointer. Two separate software-rendered touchscreen attempts arrived too late for a toss, including one at 1,575.8 ms. In a prolonged three-finger fixture hold an actual Drive expired after 17.3 ms dispatch and 101.2 ms until poll. The expiry window has not changed. Next check the spin buttons against player silhouettes on narrow landscape courts.

### Iteration 58 · Touch availability, cycle 5

The earlier landscape spin strip reached 165.6 CSS px into a 640×360 court, leaving little clearance for the near player and sometimes covering an arm. A tighter central-court test failed on Top at 568×320. Scale the spin strip with 7% of viewport width per key while retaining a 44 px minimum. The accompanying layout test now covers nine sizes across four configuration combinations, with a central exclusion area 49% of landscape width.

The frontend build, 89 controls tests and all 36 layout cases passed. Inspected the actual game at 640×360 in hold and mirrored tap modes and 568×320 in mirrored tap mode. The horizontal opening at 640 grew from 338.4 to 357.6 px, and at 568 from 298.1 to 302.4 px. The smallest target was 44 px. The 320×568 mirrored portrait frame still obscured the near player's torso. Next adapt the portrait grid around the near athlete.

### Iteration 59 · Touch availability, cycle 6

Real 320×568 portrait screenshots showed the near athlete's torso and legs obscured by Back, Base and the shot grid. On a short portrait screen, arrange six shots down the outer edge, place the spin row below the court and keep movement and placement together at the opposite side. Keep the previous configuration on taller phones.

Inspected 320×568 and 390×844 ready frames for standard hold and mirrored tap in the integrated Chromium game. The gap between the movement and shot areas grew from 58.8 to 174.4 CSS px at 320×568, clearing the near athlete. The tall layout retained its 85.4 px gap. All 44 layout configurations, 89 tests, the build and real-browser fixture passed, including two-finger placement (+0.88, +0.88), three-finger aim retention and mirrored activation. Next test layout changes during a captured shot and square viewport clearance.

### Iteration 60 · Touch availability, cycle 7

At e34661e a resize from 375×750 to 375×725 kept a captured Serve armed after the buttons moved. Releasing it entered a rally without a fresh gesture. A square 320×320 frame clipped the top shot by 16 px and covered Pause. Share one matchMedia decision for the side placement class and cancellation, including a 440 px lower bound. Keep deliberate spin selection. Check both breakpoints, square screens and rotation.

In the real browser the resize cleared the held marker and release left the game waiting for Serve. The square grid moved to y=216 and cleared Pause. Inspection still showed it in front of the near player, so a separate compact arrangement is needed there. All 64 layout checks and 89 controls tests passed, as did the build. The first browser fixture run missed a Push. An unchanged rerun passed all cases, including the new resize and three-finger controls. Next improve square-screen clearance without reducing target size.

### Iteration 61 · Touch availability, cycle 8

At 320×320 the lower-right controls covered most of the near athlete. Split the controls into a two-column shot cluster on one edge, with spin and movement on the other. Match compact layout changes to the cancellation path. Add 360×360 and 375×410 checks and assert that the middle fifth remains clear of every control.

Inspected the live 3D game at 320×320 and 375×410 in standard hold and mirrored tap modes. The central opening was 92 and 134 CSS px respectively. The torso and head were visible in all four frames. In mirrored tap at 320 the player's outer foot was still close to Move. The smallest target was 44 px. All 72 layout checks, 89 controls tests, production frontend build and browser fixture passed. Next verify the phase, focus and handoff paths in the integrated release.

### Iteration 62 · Touch availability, cycle 9

The latency fixture displayed six shot buttons before import and twelve after it. Vite added a revision query to the module script, so importing the bare path booted a second input loop. Reuse the exact script URL and require one mounted touch panel. The focused browser check observed six buttons and ten delivered taps at 26.6 ms median dispatch.

The integrated release passed the new focus check with a single Enter toss at tick 193 followed by rightward movement. Touch placement then Space delivered (−0.88, −0.761) on a mirrored panel. Both controller modifier release and stick return checks passed. In the separate unscheduled SwiftShader run 10/10 keyboard and 0/6 touchscreen returns reached the deadline. Median touchscreen dispatch was 689.0 ms with 2.1 ms to poll. Browser long tasks overlapped 4816.5 of 4875.6 ms of touch dispatch waits. The isolated fixture delivered nine taps and expired one correctly after 76.2 ms to dispatch and 15.7 ms to poll. Next revalidate on integrated main without relaxing the age limits.

### Touch availability verification

The nine branch revisions from 7d770e1 through 2d003ac preserve the tested changes. Run the layout checks with `CONTROLS_FIXTURE_PORT=5173 python tests/controls/layout.py`. Run the integrated entry check with `CONTROLS_TAP=1` for the fresh toss and subsequent keyboard movement. Keep unscheduled latency measurements separate from the mapping checks.
