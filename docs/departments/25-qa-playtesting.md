# QA and playtesting

## Reproduction

Run from the repository root with the project Node version. Browser dependencies are isolated from the production build.

```sh
npm ci
npm test -- tests/qa
npm run build
npm ci --prefix tests/qa
./tests/qa/node_modules/.bin/playwright install chromium
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

In a second terminal run the controls first, then the actual application.

```sh
node tests/qa/play.cjs http://127.0.0.1:5173/ --calibrate
node tests/qa/play.cjs http://127.0.0.1:5173/
```

For installed Chromium omit the browser download and export `QA_CHROMIUM=/usr/bin/chromium`. Use `QA_SOFTWARE=1` only for trusted local content on a headless machine. Software rasterization says nothing about physical GPU performance. Browser samples stay in memory. The runner accepts loopback URLs, sends Space and ArrowRight, and samples four frames. A visual pass alone does not establish that input reached the simulation.

For saved screenshots and a controlled touch serve, see [Touch controls over the serving athlete](#touch-controls-over-the-serving-athlete).

### Exhibition from first serve to rematch

Run the frame boundary tests with `npm test -- tests/qa/serveWindow.test.ts`.
To exercise the integrated release, use the browser setup above and run
`npm run release`, then `npm run preview -- --host 127.0.0.1 --port 4173 --strictPort`.
In a second terminal, run both keyboard modes, the touch variant and the simulated controller point.

```sh
node tests/qa/exhibition.cjs http://127.0.0.1:4173/
node tests/qa/exhibition.cjs 'http://127.0.0.1:4173/?controlMode=tap'
node tests/qa/exhibition.cjs 'http://127.0.0.1:4173/?controlMode=tap' --touch
node tests/qa/point.cjs http://127.0.0.1:4173/
```

The exhibition starts at seed zero. Press Space on the first ready frame.
After the opponent strikes and the ball lands on the near half, drive with J.
Pause, cancel a restart, then confirm one. The opening must repeat. Continue
with a short topspin serve using Down, E and Space. Hold Space for 75 ms in
release mode, or tap each key separately in tap mode. Try Space while receiving
and step right with D. The CPU must remain the only server on that point.
The runner cycles through drive, block and push on the first playable return
of each rally. It compares the scoreboard and announcement with point awards,
checks service rotation and game boundaries, then uses **Play again** and
checks the opening and fresh statistics.

With `--touch`, Chromium emulates a touch screen. The runner taps the on-screen
serve and return buttons. For the short serve, it taps low on Place and selects
Topspin, then returns both settings to neutral. It still uses the keyboard
for the sidestep, invalid service attempt and pause, and clicks menu buttons.

Playwright controls key timing and batches at most 16 simulation steps per
frame. The observer reads the shipped WASM packets. It never sets scores,
replaces controls or retries missed serves. Each wait is bounded to 12 seconds
of simulation time and the match to 160 decisions. These are QA limits.
The reported contact counts group rallies with a near paddle contact after
a swing by server, near then far. Contacts can include misses off the table.
Only the opening requires two returns to land. The timing and outcomes describe
the game under scripted input and provide no hardware latency or footage
measurements. Set `QA_CAPTURE` to a path prefix outside the checkout for
Chromium captures ending in `.result.png` and `.rematch.png`.

## Acceptance matrix

| Area | Release criterion | Verification |
| --- | --- | --- |
| Delivery | Clean install, tests, build and release, no failed application resources or WebGL errors | CI and local browser |
| Visibility | Live WebGL2 surface covers ≥40% of viewport without clipping at 1280×720 and 844×390. Central 70% on each axis has luma p95−p05 ≥15 | Browser |
| Motion | At least two frame pairs with ≥0.02% of central pixels changing by ≥12 in an RGB channel across ≥2 screen tiles | Browser in active play |
| Replay | Repeated seed and inputs produce identical ordered snapshots and events at 240 Hz | Replay and rally tests on assembled builds |
| Physics | Finite positions, normalized rotations, bounded contact speed, correct bounce and no tunnelling | Service fixture, wider contact stress pending |
| Competition | Legal serve and let outcomes, two-serve alternation, deuce, two-point margin, match end | Rules publication fixture |
| Control | Keyboard and controller inputs register once per trigger, release on blur and disconnect | Browser input trace, hardware pending |
| Broadcast | Table, players and ball readable during rally, continuous tracking and no visible limb discontinuity | Projection and human review pending |
| Presentation | No HUD overlap, clipping or unreadable scores after resize, replay or match transition | Human review pending |

These are QA tolerances. No footage measurements have been used.

## Cycle 1 · Detecting false visual passes

Base `103eb869d8fc86d2c5a7467fe76f40621295b475`. Four Vitest tests and the frontend build passed.
Playwright with software Chromium measured a luma range of 84 on the Three.js calibration scene at both sizes, and rejected both deliberately blank and frozen scenes.
The actual root displayed the version string and failed the live canvas requirement after 15 seconds. This is expected on the initial toolchain seed. Next, exercise native replay and the rules interface against production candidates.

### Prospective integration findings

Applied each PR diff to a separate working copy of the base, without changing any remote branch.

* PR 1 at `e747aab` fails `g++ -std=c++17 tests/engine/clock.cpp` at clock.hpp line 14. Defaulted equality requires C++20. C++20 test passed. This is a consumer incompatibility even though the seed CMake target does not yet include that header.
* PR 2 at `e22478a` produces TS5097 at design/index.ts line 1 under `npm run build`. The project compiler disallows explicit .ts endings in imports.
* PR 3 at `9296229` declares synthetic timing evidence only. Real calibration remains unverified.

## Cycle 2 · Reproducible candidate checks

The seed native build passed even with the incompatible clock header. Introduced an independent include check for each header, followed by the project CMake target. Replaying the three heads above reproduced the C++17 failure with exit 1 despite a successful link. The candidate assembler also rejected an intentionally overlapping pair before writing the destination.

Use fetched branch refs or commit IDs. The assembler writes a fresh sibling directory and prints a JSON manifest of every resolved SHA and path. It rejects overlap instead of choosing a winner. Inspect changes and run the checks from the new directory. Never use the candidate as a push source.

```sh
git fetch origin
python3 tests/qa/candidate.py ../candidate origin/studio/25-qa-playtesting origin/studio/01-core-engine > ../candidate.json
cd ../candidate
npm ci && npm test && npm run build
bash tests/qa/compile.sh
```

On base `103eb86`, the following candidate passed 90 Vitest tests across 19 files, the frontend build, all 13 header probes and the native executable. Engine clock also passed under C++17 and engine native replay, history and clock tests passed. The TS5097 and equality failures no longer reproduced.

| Department | Head in candidate |
| --- | --- |
| 01-core-engine | `49411e3c1910b3025e2991cf6b4d8d5bb93be6ed` |
| 02-ball-physics | `072f9def36dfb621168eddf2a954c4a25f35c87c` |
| 03-paddle-contact | `afe243d6760bb0a7607d15a8f2819cd01e9ca81c` |
| 04-player-biomechanics | `3c35b68f4f08687a7d3d4be9cbfa47be800c2754` |
| 05-skeletal-animation | `967b92824bf1c820431d32abcee2199e8cbe9a25` |
| 06-controls | `e0f591b9c5db96d0d8debe6968f552e93873bcce` |
| 07-opponent-ai | `b785ecc8d1f972018f14315a2653115253fa8c47` |
| 08-match-rules | `89c4db9bfd2d7238f1966bb35fa69bcbccd3ecee` |
| 09-rendering | `c18b1ba7f377150a05de7d5302826e2a43cb3d7c` |
| 10-lighting | `96645a5cbe6ed768ec37cca7bfcc761873d88e71` |
| 11-arena-modeling | `c9f76eef1c67e86f950d5fc0872f9a4b057ced0e` |
| 13-materials | `1483e6f8d6ba13fc07058dc18b4b9243a716141a` |
| 14-cloth-simulation | `3612d7e5d400dc58426074b2e9f1634c077974c3` |
| 15-broadcast-cinematography | `b0f0b693776d69d801dd036af4af6e60884bacc5` |
| 16-visual-effects | `d93c7cca50c63d0d108a36bff596a7384f7ac192` |
| 18-game-design | `915365f2988af72bedba19508ae41275a8a0e3b8` |
| 19-ui-ux | `f78dddc8657c3f6119b36d51d68b9de71d11adda` |
| 20-tournament-systems | `13753c6b9535ec606754caf88e72755bd8c2bbb0` |
| 21-career-mode | `0a55ee2fd99efcd335e9c9967aa1fcddafd1a3f8` |
| 22-reference-research | `22e904dce4d7c60859de75c25f16b98bb6170d8f` |
| 23-architecture-integration | `b4e87b444d927758266d239725998172e6991000` |
| 24-performance | `89d310a1f1a954692cce2aabfb2187a4c3732df7` |
| 25-qa-playtesting | `43bdec2bd1bf09173db5387867142d9ca6636444` |

Next, compare the integration entry with gameplay signals and verify that advances in tick numbers produce physical movement.

## Cycle 3 · Repeatability versus playability

Both candidate builds passed the architecture entry test, including a WASM fetch, WebGL2 and advancing ticks after resize. This was insufficient evidence of playable simulation. A new differential test feeds identical commands through the production native bridge and the actual release module. It compares every field, including event order, across 1,440 ticks plus reset, two seeds and two runs. Within a backend repeated resets must match exactly. Across backends allow 1e-8 absolute or relative error on continuous values and no error on discrete values.

Run after `npm run release` on Linux with engine, architecture and dependencies assembled. Validation helpers also run alone.

```sh
python3 -B tests/qa/test_replay.py
python3 tests/qa/replay.py
python3 tests/qa/replay.py --require-play
```

* Two validator tests passed, including 12 malformed packet mutations, event mismatch and a 1 mm trajectory divergence.
* Candidate from cycle 2 passed 5,764 packet pairs. Both player and ball displacement stayed at zero. The stricter play gate failed on locomotion. Chromium showed only the table, court and HUD. No central motion was detected over three intervals.
* The next candidate passed 134 Vitest tests, native build, release and Chromium entry at 960×540 and 390×844. Both athletes were now visible. All 5,764 packet pairs matched. Near-player peak X movement reached 1.107 m. At seed 0 the ball moved 1.124 m with the server, yet the phase remained ready and there were no events for either seed. The play gate correctly failed on the missing rally. At the browser root Space and ArrowRight produced zero changed pixels in three sampled intervals. Treat this as a gameplay gap at that revision.

Second candidate heads in department order 01–25 on base `103eb86`:

```
17e00004 11fd92fe eb23042c 9ba2b8a6 0921539a b78e5c24 e57ca7b4 f63d457e 0d7a8edd e9fe0b9c
c4b2cc43 0d5c320d 6efb3971 06f76531 716b31a9 ae4a5c35 6fd068e8 00257587 c835080e c437ceb1
10e0c635 ca0c3204 d04cb659 a697c8fa 77e057e6
```

Next, test the physical contact and scoring modules directly to isolate the source of the missing events.

## Cycle 4 · From paddle to decision

The inert app did not establish which subsystems worked independently. Added an integration fixture that passes a real swept rubber impact to the flight solver for the remainder of the contact tick, then sends measured bounces to match rules. A separate controlled sequence covers fault and let handling, service rotation, deuce, terminal decisions, packet order and rejection after match completion.

Run `bash tests/qa/rally.sh --wasm` from an assembled tree with ball, paddle and match. Omit the flag for native only. The six mirrored serve paths and 48 lets plus 48 scored points passed in native and Emscripten 4.0.10. Printed bounce coordinates matched to five decimals. With PRs 14, 7 and 11 at `c132d710`, `8ab9d6e2` and `fe59ce44`, the 3.75 m/s near-side stroke landed at Z +1.07246 and −0.71417 m. On the earlier combination `b97b1dea`, `8ab9d6e2`, `8d99c2d5` the same shot landed at +1.07246 and −0.84389 m. Both paths obeyed the service sequence. These are simulation outputs, not observations from real play.

The full candidate with engine `c7a117ee` passed both Chromium entry sizes but still produced no rallies in the strict replay. Visual inspection at 844×390 showed both athletes, the court, shadow and upper-left scoreboard. Combined tests passed 174/175. The sole failure reproduced with only animation `931d7ebd` and characters `426303df` layered on `103eb86`, and persisted with characters `1d1e3e7e`. The grip assertion measured 0.085 m error. After animation `34bf711` avoided the second pose writer, both revised athlete tests passed with characters `1d1e3e7e`. The revised tests separate the stand-in from the actual mesh, so the original 1 µm assertion on the mesh still needs independent verification.

Next, trace keyboard and controller signals at the real WASM boundary and verify input handling independently of court motion.

## Cycle 5 · Browser input delivery

Motion cannot identify lost actions or stuck input. The Playwright workflow now observes eight command fields at the production WASM boundary through an in-memory wrapper around the original release loader. It forwards the original arguments and return pointer. WebGL and WASM stay real. A standard gamepad is emulated. Hardware timing remains unverified.

```sh
node tests/qa/inputs.cjs http://127.0.0.1:4173/
node tests/qa/inputs.cjs http://127.0.0.1:4173/ --serve
```

Use the first command on an interactive opening court. The second additionally requires the near player to serve first. Run against a built preview after installing browser dependencies. The log includes the dispatch and first-poll ages of the Space release. Delayed input is a failure even when drawing and replay pass.

On this 25-department candidate from base `103eb86` (ordered 01–25):

```
7359e6456 c132d7108 8ac737515 1d54c7600 34bf71180 9ca32746c 42520154f fe59ce445 9d1d33979 bb6bd0845
fd7989688 0645b0514 5406ce05d a4d3e2b19 88845170e 4b1bfa2ec 46a7ecf0f 81fe26be4 b8c4ac75e c13d7cedd
c4468287d 792d1ec58 f2385f672 92cec9125 0b1bfd5d6
```

* 214 Vitest tests, 16 header probes, native executable, release and both Chromium entry viewports passed. Visual inspection at 800×450 showed both players, paddles, court and scoreboard. No conclusion about image quality on other GPUs.
* Replay now passes the strict gate. All 5,764 packet pairs matched. Each seed emitted two serves, two paddle contacts, four table bounces, two floor contacts and two points. No multi-hit rally demonstrated here.
* KeyD reached +1. Gamepad move −1 and aim +0.74475 arrived together. ArrowLeft aim reached −0.88. Blur, resume, keyboard release and disconnect yielded neutral movement and aim. The near player moved in both directions.
* **Open input defect.** At 512×288 in software Chromium, two service tests failed. The instrumented run measured 147.7 ms before event dispatch and 148.1 ms from keyup timestamp to first observed poll, exceeding the 75 ms buffer. Zero service pulses reached the engine. This is evidence under slow rendering only. Retest after input and rendering changes, alongside a timely-release positive control.

Next, check the next candidate against the same input trace, exercise a complete visible rally and independently measure grip and court framing.

## Cycle 6 · Live hand and camera verification

Scripted arm poses passed despite an unreachable paddle target during a live return. Added `QA_RELEASE=1 npm test -- tests/qa/view.test.ts` for assembled release trees with the production loader, paddles, characters, animation and broadcast modules. After `npm run release`, this pushes 720 input frames through WASM, forwards the commands and events to the scene and samples every fourth simulation tick. It measures the hand joint against a point 130 mm below the blade centre in paddle space. It tracks projected table corners, head, feet, hand and ball centre. Projection checks cannot detect occlusion or finger contact. The optional test is skipped in isolated builds and fails if explicitly requested without every dependency.

First combined candidate, department order 01–25 on `103eb86`:

```
cb1ad35d9 77eb7a868 e0a435142 08eaa656e c2619b3ee ea9db28d6 8eb5591ed de30e6967 00dead033 365626bc7
8eeb580f7 5da6e9e55 13c407e1b 4b53ee938 88845170e 44c56e93b 46a7ecf0f d95cbe992 b8c4ac75e 51eaaaeae
581d5082a a715a9dc7 cd4afabaf 3dfb8e852 4a9b202d2
```

246 default tests, native, release, replay and browser entry passed, including pause at tick 608 and restart sampled at 144. With the real grip and input hooks the near hand missed the 20 mm limit on 3 of 142 rally frames per viewport. Maximum error reached 256.7 mm at tick 564. The extended 250 ms service buffer still expired on software Chromium at observed release ages of 390.9 and 599.9 ms.

Second candidate on the same base:

```
5343ce649 97777b032 4f35e7e81 1c9f4f9e5 a5204f807 4b18032ee cc9e0594f de30e6967 3ddc47be0 9e8694af9
c62c30d45 5da6e9e55 14b7c3801 e66f55854 88845170e c54233fb5 e3dbd9030 d8cf0391f 5a2ee3a64 51eaaaeae
9efba9b56 a715a9dc7 09a1d751c f73809ac6 4a9b202d2
```

264 default tests, native, release, entry and 5,764 replay packet pairs passed. **The grip gate still fails.** At seed 0, tick 260, near player hand Y=0.789 m versus target Y=0.720 m. Peak 3D separation 102.1 mm. Five of 130 sampled rally frames exceeded 20 mm. The far hand passed. Minimum projected ball diameters were 4.61, 2.50 and 3.48 CSS px at 1280×720, 844×390 and 390×844 respectively.

Supplied reference observations describe a broadside view with the table occupying approximately 31–32% of width and Y=53–67% of frame height. The 16:9 down-table view measured 18.15% and Y=37.2–63.4%. These are different viewpoints, so this comparison is descriptive. Alternating contacts occurred 875 and 500 ms apart in the simulated sequence. The second interval lies inside a supplied 400–700 ms example of rapid play, sampled at 40 ms resolution. Neither example establishes a universal limit. No direct footage decoding by QA.

Next, check controller-initiated play from the real browser and remeasure the grip against the next pose revision.

## Cycle 7 · Score an entire point through the browser

A movement trace and offline packet checks could both pass with a stale scoreboard. Added `node tests/qa/point.cjs http://127.0.0.1:4173/` to drive a standard emulated controller through an actual match on a released build. The test checks the opening score and server, holds the right bumper through a charge sample, releases once, then checks service landing order, tick continuity, event actor, point tick, rendered score and updated accessibility status. It requires the production UI and near-player opening service. No keyboard stroke is injected.

The second cycle 6 candidate delivered a single serve at tick 225 and score 0–1 at tick 724. On the next 25-head candidate below the same workflow passed with one service pulse at 209, racket at 304, bounces at 332 and 456, opponent racket at 514, near racket at 650 and point for side 1 at 708. The near player never pressed a swing button. The extra near contact occurred with the stationary ready paddle. Observing contact alone cannot establish a successful swing.

Candidate heads in department order 01–25 on `103eb86`:

```
01166a042 239aa0cfb 8a59597b3 1201df692 f85db3451 0dfea3a7b b71a4e400 5fd4213d4 e5fe4a779 0b6c74527
c3febc795 a7ac58c13 e66897916 eecfbfc6d b44e5512a c54233fb5 7791b04ee 4235b971a 21611aa47 416bc3fd3
21a7168ea a715a9dc7 09a1d751c 723333f60 752b66e4a
```

Default suite passed 306 tests with the one opt-in view check skipped. Native, release, six mirrored serve paths and strict replay passed. Running the view check separately confirmed the near grip issue at tick 260. The revised 16:9 camera now projects the table over 31.50% width and Y 52.92–66.96%, consistent with the supplied broadside example. The smallest projected ball diameter during sampled over-table frames increased from 4.61 to 5.54 CSS pixels at 1280×720. Next, test history rollover during live scoring.

## Cycle 8 · Replay rollover during live points

The initial differential replay covered six seconds, shorter than the new eight-second instant replay. It could not detect stale reads or corruption of the current match when old frames were overwritten. Run `node tests/qa/history.mjs` after a release containing engine instant replay. The test instantiates two real WASM engines, issues identical input to both and seeks throughout just one of them. Every live packet is compared to the untouched instance.

On the cycle 7 candidate, two runs each exercised 11,594 live ticks across two seeds, including 14 points and 118 events. The 1,920-tick history passed 8,762 exact seek comparisons and rejected 8,260 future or expired targets. No live differences appeared after scrubbing. Browser entry also passed pause and restart. At 960×540 the broadside view displayed both players head to shoes, the centred official, a blue table, charcoal floor, blue rail lighting and the lower-left score. This was an inspection of the game itself. Next, verify live player and scoreboard separation during lateral movement and check lower-frame-rate service.

## Cycle 9 · Scoreboard separation after movement and resize

A subject inside the camera frustum can still disappear behind a DOM score overlay. Added a browser check that observes the original broadcast module on the Vite development root, projects 11 landmarks through its live camera, then compares them to the actual score element. Run `npm run wasm` and start `npm run dev`, then `node tests/qa/framing.cjs http://127.0.0.1:5173/`. It requires characters, camera, controls, engine, paddles, UI and a ready court. The scripted path alternates D+S and A+W for at least 96 simulation ticks and checks the endpoints. This measures joint and object centres only. It does not guarantee clearance of the entire shoe mesh or every intermediate frame.

Candidate heads, department order 01–25, base `103eb86`:

```
6c8228fbf f211bfe08 ee2326315 eafbaf2d8 1affb77b3 a4facaef4 89c5e1cf2 5b2ebc51b ad3113a6e 75f517d68
13155e1a1 b70cae814 d5c29413d 90dab2baa 3a3ec4b23 784cb79f1 8a184b994 f3fcff863 0f3a47983 723fb9c8c
656fafc10 f4153aa73 09a1d751c 9711f79b0 0f5034cae
```

The 66 projected centres across six samples remained on screen and outside the scoreboard. Minimum distance was 26.59 CSS px at 960×540, 9.79 at 640×360 and 174.86 at 390×844. The 640×360 near shoe needs a silhouette check. Default tests passed 337 with one opt-in test skipped. Native, release, pause/restart, strict replay and history comparisons passed. Explicit view test still detected 102.1 mm of near-hand displacement. The new rally's post-serve alternating contacts were 454 and 458 ms apart. Next, measure the visible shoe silhouette and verify the live HUD on the next integrated baseline.

## Cycle 10 · Deformed shoe geometry

Joint clearance overestimated the actual gap. Extended the same browser entry check to skin and project both players' shoe vertices with the current skeleton and geometry at each sampled instant. The gate now rejects any sampled vertex inside the scoreboard and reports the nearest distance. This is a conservative geometric probe. It does not model depth occlusion, pixels between vertices or motion between samples.

On base `103eb86`, department heads 01–25 were:

```
879b1473b f211bfe08 ee2326315 eafbaf2d8 04511f677 29147e007 89c5e1cf2 c8f9f24ce ad3113a6e 75f517d68
8ff796e2d 16f066b2f d5c29413d 67f8731e2 fa3865e87 80ab180bf 8a184b994 f3fcff863 7c222e58f 915514c46
e8f04a3c6 f4153aa73 48e0af828 5e974cc01 0f5034cae
```

With the new probe applied to this build, zero of 18,032 projected shoe vertices overlapped the score in six samples. At 640×360 tick 244, the ankle centre cleared by 9.78 px while the closest shoe vertex cleared by only 2.02 px. The minimum shoe gaps at 960×540 and 390×844 were 15.56 and 242.23 px. The combined candidate passed 348 default tests with the opt-in release test skipped, 18 C++17 header checks, native executable, release, both entry sizes, pause/restart, strict replay and history rollover. The explicit view check still measured the same 102.1 mm hand error at tick 260. Next, retest that defect on the integrated main line and sample motion between pose endpoints.

## Grip regression · 1 · Late swing coverage

Main `cf14115fc4fc636b2d9da6bb7256909ea226d661` passed 154 default tests, native, release and real browser pause/restart. It lacked the production engine, characters, animation and broadcast required for the opt-in check. The next checks use this base plus the following pinned candidates, in PR order 26, 24, 22, 21, 18, 15, 12, 8, 5, 4, 2, 1. Apply the QA changes on top.

```
f9ccbb516f b2f63551bd 9667abddcd f27b800800 84634f1516 c8d7fb2e22
2d269897eb 8448c52701 881bf30f1a b6a56c53af 78b2554f12 e7eff58f54
```

The previous 78 mm miss at tick 568 disappeared when the rally ended at 403. Earlier, at 568, the ball was already at Z −3.11 m while the near grip target dropped to Y 0.263 m. A 1,200-input search across two seeds, five powers, five depths, three lateral aims and eight swing offsets found 37 runs with blade centre below 0.43 m, 35 while the ball was past the far end. Added three low-target cases. Run `QA_RELEASE=1 npm test -- tests/qa/view.test.ts --reporter=verbose` after release. The original case passed. All three additions failed the unchanged 20 mm gate, reaching 74.19 and 91.12 mm at 564 and 138.28 mm at 580. The deepest miss had target Y 0.228 m and hand Y 0.358 m. The ball was under the table, so ignoring only shots past the far end would be insufficient.

The unmodified combined candidate passed 381 default tests, native and release. The browser entry timed out once at 12 s. Direct inspection at 960×540 on the production root showed the game running, both players on screen, a visible ball and the official behind the net. Next, sample every simulation tick and quantify the duration of each failure.

### 2 · Continuous miss windows

The 60 Hz samples missed the largest displacement. Added separate 240 Hz animation passes using every production packet, plus contiguous per-side miss windows. This measures simulation-tick exposure. Browser presentations can occur less often. Two default tests verify the exact 20 mm threshold, peak selection, gaps and invalid values.

On the cycle 1 candidate the opening case and both window tests passed. The new cases still failed. Near-side windows were 563–565 (93.02 mm peak), 563–566 (134.25 mm), and 572–583 (139.55 mm). The last spans 12 failing samples, 50 ms at 240 Hz. The 60 Hz wide swing peak had been 43.14 mm smaller. No far-side misses. The unmodified entry rerun passed at both screen sizes including pause/restart, frozen tick 608 and reset 132. Next, verify the late swing in the actual browser application using the real WASM and bound character rig.

### 3 · Live browser replay

The simulation harness alone did not verify that the released pose reached the browser. With WASM built, run `npm run dev`, then `node tests/qa/contact.cjs http://127.0.0.1:5173/` with the same browser setup as the other QA checks. The script drives deterministic commands in place of device sampling, seed 2 and synthetic frame timestamps through the real app loop. It preserves all engine outputs and waits for the target presentation, including GPU backpressure. Use the separate controls tests for device coverage.

On the cycle 1 candidate the deep return failed in Chromium twice at displayed tick 581. The bound hand missed the handle by 139.553 mm, 8.204 CSS px in the 640×360 view. The image showed the left athlete reaching down beside the table with the ball beneath it. The numeric metric uses the palm joint and handle anchor, not the visible outline. Next, compare source IK with retargeted palm and confirm the newer animation on exactly the same inputs.

### 4 · Isolate animation and retargeting

Changed module order to match application startup and independently measured source RightHand to grip, source to bound palm and bound palm to grip. At tick 581 on the cycle 1 candidate the source missed by 139.553 mm with less than 0.001 mm of transfer error. This isolates the miss upstream of mesh retargeting. Replacing only animation `f27b800` with `bd9e90e387f202fda99897007704f9b25aed0594` on the original 25-head checkpoint (engine `9d2f01a`, same WASM bytes) fixed the earlier 78.05 mm failure at tick 568 on all three screen sizes.

On main `cf14115` with PRs 30, 29, 28, 27, 26, 24, 22, 21, 18, 15, 12, 8, 5, 4, 2, 1 in order:

```
7f57b6347c 4bb2915193 f819f45e6c 190e7f9ae3 496c648d28 1dc9a72e24 9667abddcd bd9e90e387
dba684e631 8894352bac 2d269897eb 6124c9ecb5 881bf30f1a 8bcf6153de 78b2554f12 e7eff58f54
```

The base candidate passed 396 default tests, native, release and browser pause/restart. With this QA revision all six focused tests passed. The deep return still reached the same low blade at 581 with the ball under the table, before floor contact at 584. The rendered 640×360 view showed the athlete leaning farther forward and the hand at the paddle. All three errors measured below 0.001 mm at tick 581. Next, retain this case when an engine change alters the rally and verify both sides independently.

### 5 · Retain the pose when physics evolves

Captured the original game's numeric ABI packet from cycle 4 tick 581. The default test decodes the packet and checks the bound palm after a seek, then repeats with a half turn and exchanged sides. Both passes switch 1280→640→1280 widths, compare the visible paddle with the authoritative state, and reject any snapshot mutation. This static case contains no command history. Its displacement differs from the moving test. It runs automatically when both character and animation modules exist. The explicit release mode still requires them.

The earlier cycle 1 overlay failed on both sides at 163.46 mm. On the cycle 4 overlay both sides passed. The full default suite passed 400 and skipped five, and `QA_RELEASE=1 npm test -- tests/qa` passed 12 with no skips. The live browser test also passed at 581. On the QA branch based on `cf14115`, 156 default tests passed and six required missing departments or explicit opt-in. Release and both entry sizes passed with pause at 429 and restart at 96. Next, exercise complete matches, service alternation and independent score reconstruction on integrated release builds.

### 6 · Reject post-point false positives

The next game build had already awarded a point at 581. Chromium showed an upright pose with palm Y 0.853 m. A fixed tick could no longer measure a low live swing. The browser probe now uses a separate instance of the same WASM release to search four command sequences for the lowest active blade centre after service. It then drives the selected sequence through the real application, checks the exact presentation tick and blade height, requires rally phase, and keeps all three 20 mm limits. The numeric seek case still preserves the specific low return at 581.

On main `cf14115` plus the following PR heads (39 through 1 in descending order, open PRs only), the unmodified integration passed 502 default tests, 12 explicit QA tests, browser entry, restart, WebGL recovery, native GCC and Clang builds, and 2,400 parity frames at zero peak difference.

```
a53acd519f 1d85306866 98e8d45935 a62e4cfb3c 9c121067d1 b5eae94146 333b168d45 6d426f457f 7c77a6b080
0dbbb40229 4bb2915193 08d26904b9 190e7f9ae3 6f626ee580 ed29ced561 72f90010da da1f829e4f
d25878e01c 491050ed23 0035ae8168 5d4a3b8f48 8e5ff51d2f 71b050d5ab abd97ab87e 017e181e05
```

With this new probe the candidate passed in Chromium at tick 703, seed 0, blade Y 0.47909 m and less than 0.001 mm displacement. The cycle 1 overlay still failed at 575 with a 129.76 mm gap. Next, validate this on merged main and complete the scoring workflow.

## Complete match and scoreboard validation

Based on main `a079f7da8239a6372edbc35d48cd09ad9341546b`. The 574 tracked file contents matched the pre-merge 25-revision integration. The gameplay tests below need all five engine features in the release. Run from the repository root with the project Node version after `npm run release`.

### 1 · Verify match scoring independently of the interface

The point and grip probes ended before a complete match. Added `node tests/qa/series.mjs` to reconstruct game and match winners, two-point service turns, deuce service, first server rotation and the final event order from point decisions. It compares the scoreboard on every tick and keeps sending nonzero commands for one second after the result to catch terminal drift.

The release passed eight fixed-cadence trials over 278,096 ticks, 341 points, 24 games and 16 game breaks. The far player won all eight. No deuce occurred. The next check needs meaningful variation through the actual control mapping and both sides winning.

### 2 · Exercise control mapping and actual deuce

Cycle 1 at `92db26f` missed deuce and near-side winners. Replaced its scheduled swings with deterministic controller intent through PlayerInput and commandFor. Movement follows ball position, the return decision latches once per approach, and production code handles shot power and eligibility. This exercises simulated controller input at the mapping boundary, without a physical gamepad.

Two runs of the eight-seed release produced identical reports over 327,608 ticks, 427 points, 27 games, 1,004 contacts, three deuce ties and six near-side wins. Seed 5 played all five games. The longest gap between decisions was 1,570 ticks. The next check needs to distinguish a single-tick early restart from a normal break.

### 3 · Check the clock through each point and game break

Cycle 2 at `3547b78` could not distinguish an early ready state from a correct reset. Added event silence and phase checks on every tick of the 240-tick point break and 480-tick game break, plus a 128-seed stress run. A deliberately one-tick-short expected break failed at seed 0, tick 649. The production engine was unchanged.

`node tests/qa/series.mjs --stress` passed 5,197,591 live ticks, 6,813 points, 421 games, 293 inter-game breaks, 72 deuce ties and 128 match results. The controlled near player won 90. No lets occurred in this run. The separate mirrored native and WASM rally fixture covered 48 lets apiece. These packet checks do not prove that a viewer sees the correct winner or totals. Next, compare the rendered match result to the ordered engine events.

### 4 · Compare Match stats with every completed rally

Cycle 3 at `d7cff87` had no browser coverage. Start Vite at a local origin after the release build. Run `node tests/qa/completion.cjs http://127.0.0.1:5173/` with the browser setup above. Optional `QA_CAPTURE` names a local PNG path outside the checkout. The test wraps the dev loop to feed mapped controls and advances up to 64 normal 16-step batches per presentation. Timing here is unsuitable for latency or frame-rate claims.

Inspected the real 640×360 Chromium result for seed 2 after 34,641 ticks and 375 events. The panel matched all 46 decisions. Points were 34–12, service wins 15/23 and 4/23, fastest shots 32 and 50 km/h, longest rally four shots. The games read 11–0, 11–2 and 12–10. Play again returned to 0–0. That alone cannot detect stale match history after the first new point. Next, replay that point and compare its events and totals.

### 5 · Reject stale statistics after Play again

At `5f51797` the screen could reset the visible score and still carry the previous 46 points into the next game. The browser check now releases the old control state, confirms both games and points reset, replays the original opening and compares every event through the first new point.

Seed 2 reproduced the original first point at tick 408. The fresh panel recorded 1–0, with no completed game rows. This matched the original ordered events, including positions and speeds. A final total alone could still hide a stale live score or an incorrect winner label. Next, check each point as the HUD receives it and test a far-side winner.

### 6 · Verify every live score and both winner labels

Cycle 5 at `cafe47d` only reviewed totals after the last rally. The dev fixture now accepts a seed from 0 to 7, checks each board update within its 16-step presentation batch, and validates starting server, game winners and match title. Run the completion command above with `7` after the URL to exercise a far-side win.

Seed 7 showed all 54 updates accurately over 41,603 ticks. Player 2 won 11–8, 11–4 and 11–9, scoring 33 of 54 points. After Play again, the first decision matched tick 678 and only one point appeared in the panel. Inspected both Chromium panels at 640×360. Those three games fit on one page. The next check needs a full five-game match, both history pages and a smaller portrait layout.

### 7 · Cover the deciding game and responsive results

The three-game run at `724e3fc` never opened a second history page. The browser probe now reads all five winners and scores across both pages, navigates back and checks clipping and overlap at 640×360, 390×844 and 960×540. Run `node tests/qa/completion.cjs http://127.0.0.1:5173/ 5` against a development server with built WASM. In Chromium on the same base, seed 5 reached tick 65,440 with 696 events. All 85 score updates and 81 box checks passed. Player 1 won games 1, 2 and 5. The rematch repeated the opening decision at 658, with fresh 1–0 totals and no old results. Next verify short placement with an unopposed flight and check paired spin inputs on the integrated candidates.

## Full-match contact recovery · base 956c56e30be5b30f4823a38691904debcf3cebae

### 1 · Detect stalled ticks under sustained pressure

The 2,400-frame parity test passed on an integration candidate that rejected native tick 49,476 for club seed 117. After a release build, run `bash tests/qa/pressure.sh` to replay whole matches through the shipped bridge. A persistent public opponent instance supplies the near-side commands. The test fails on the first frozen tick and records ten neutral retries for diagnosis. On a079f7d with 5e761b6, e78884f and 2ffe2fc it detected all eight previously located stalls and returned failure. On the new clean main all eight reached Match in 606,092 ticks. Next distinguish a mismatched binary that reaches the same terminal tick.

### 2 · Compare ball, match and event data in the same replay

At `193185b`, feeding a release built without the updated biomechanics the newer native commands passed for club seed 133. Both ended at tick 59,010. Compare every score, server, phase and ordered event, plus position, velocity and spin with 1e-8 absolute or relative tolerance. The mixed builds now diverge at 3,359 on ball X. Matching native and WASM on 956c56e agreed exactly across 606,092 steps and 6,619 events. Next locate the player movement that precedes the ball divergence.

### 3 · Catch a pose mismatch before contact

The ball-only comparison at `da512d7` could pass while the paddle was already moving on a different path. Extend the trace with both body positions, both paddle centres and both rotations. Check unit quaternions and name each differing field. Mixing the builds on seed 133 exposed player 1 paddle X at tick 3,342, 17 ticks earlier, at 0.1119182 versus 0.1116574 m. The matching 956c56e build retained zero peak difference over the eight cases. The expanded reader used 212,588 KiB peak RSS in a local Linux run. Next avoid buffering the entire match.

### 4 · Bound the trace reader

The reader at `bdf921e` retained every command until a native match finished. Stream command and event data, preserving an incomplete record across reads. The same eight cases agreed on 606,092 ticks and the mixed builds still failed on player 1 paddle X at 3,342. Linux child peak RSS fell from 212,588 KiB to 82,808 KiB on the staged pair. Runtime was 7.45 s versus 6.37 s in these single runs under variable load. Next search a wider seed range for stalls without storing successful traces.

### 5 · Search for unseen rejections

The eight regression seeds at `79310f2` cannot detect new failing matches. Add `bash tests/qa/pressure.sh --scan 173 176` to cover every pilot skill over an inclusive seed interval. It runs natively and replays each rejected case through the release, preserving a failing exit status. In the known-bad candidate it found the three stalls 175:0, 176:0 and 173:1 out of twelve matches. Every one repeated its last tick through ten retries. On 956c56e the same scan completed 1,139,027 ticks without rejection. Next run the broader interval 1–192 on revised opponent heads and compare against the clean baseline.

### 6 · Reject invalid numbers and truncated records

A deliberate infinity at pilot field 24 slipped through `b6f0d0b`. Its relative tolerance was also infinite and the JSON peak became null. Check every transported double for finiteness and reject nonfinite WASM observations. Split the reader into a tested module. The altered full match now fails at tick 1. Tests cover the 775 interior byte splits in a two-row sample, truncated fields, three invalid counts and nine nonfinite cases. Release QA passed 15/15 and the eight real matches retained zero peak difference. Next keep the regression seeds and search each revised opponent candidate for new rejections.

## Return timing · base 8c8f392c8615820b6a5d287d050f3a0baa2f2ac6

### 1 · Replay the neutral human return through the release ABI

The native assertion at tests/engine/rally.cpp:64 could identify a missed stroke without exposing which side moved. Run `node tests/qa/timing.mjs` after `npm run release`. On this main, the serve struck at tick 96, CPU replied at 286, bounce at 368 and a human swing at 395 contacted at 412 with a clean first surface. The held combination with opponent 3ec29360 had bounce 391 and no contact. Next measure the whole range of reachable releases.

### 2 · Distinguish reachable input intervals from clean landings

After `7eb63e3f`, one hit still said little about difficulty. Added `node tests/qa/timing.mjs --sweep`, replaying every edge from the tick after the first opponent strike through 650 from an independent reset. Main gave 364 trials, 301 misses, two own-half contacts, 51 clean and ten floor-first. Contact spanned 352–414 but only 354–404 landed cleanly. Next check how keyboard profiles alter these intervals.

### 3 · Exercise every mapped rally key through the production controller

After `6a935e2a`, the neutral command did not represent an actual charged shot. `node tests/qa/timing.mjs --keyboard` holds Space 75 ms then the chosen key 25 ms in simulation time via the real key map, PlayerInput and commandFor. All 1,655 main trials ran against release WASM with the expected edge. J, K, L, U and I produced 36, 16, 35, 50 and 55 clean ticks respectively. Two L contacts ended before a surface. Next inspect their scoring packets. This measures mapping and playability, not browser event delivery.

### 4 · Preserve the point ruling on a collected long return

After `e8ba1c34`, stopping at the second CPU paddle lost the point event in that same packet. Continue through adjudication and separate collected shots from first-surface landings. On main, L at 390 and 391 produced contacts at 407 and 408. The CPU collected them beyond the end at z −1.469 and −1.470 m on ticks 508 and 510, both awarded to side 1. All 1,655 trials completed with the same clean counts. Next measure whether a short clean interval is sensitive to the input sampling phase.

### 5 · Measure the longest clean timing window and sampling offsets

After `15b72f97`, counting clean input ticks could hide gaps. The report now gives the longest contiguous clean interval and distinct offsets covered by ideal periodic input sampling. Main reached 8/8 at 30 Hz, 4/4 at 60 and 2/2 at 120. The failing combination with 3ec29360 reached only 6/8 at 30 Hz across 413–418. These are arithmetic projections at 240 simulation ticks per second, not browser latency measurements. Next reject malformed sweeps and test split windows.

### 6 · Reject incomplete sweeps and protect noncontiguous clean windows

After `d6e59d8e`, a missing interior trial could look like a physics miss. Require consecutive trial ticks, strictly increasing interval inputs, resolved contact outcomes and consistency between hits and classifications. Three Vitest cases passed, including deliberately broken sequences, repeated sampling phases, a net between clean windows and a valid all-miss sweep. `node tests/qa/timing.mjs --sweep --keyboard` repeated the 364 neutral and 1,655 mapped trials unchanged. Next use the same release probe on candidate opponent revisions and retain the original tick-395 assertion.

## Touch controls over the serving athlete

Run from the root after `npm ci`, `npm run release` and `npm ci --prefix tests/qa`.
Use the Chromium setup above. Each command starts its own loopback server.
Choose a **new directory outside the checkout** for each run. Keep the captures local.

```sh
node tests/qa/touchMotion.mjs ../serve-release 375x740 375x741 480x320 640x360
node tests/qa/touchMotion.mjs ../serve-projection 375x740 375x741 480x320 640x360 --project
node tests/qa/touchMotion.mjs ../serve-mirrored 480x320 640x360 --left --tap
```

Each size starts a fresh touch-enabled Chromium context at CSS pixel scale.
The default runs the production entry at `/`. The optional `--left` and `--tap`
select the game's existing control settings. `--project` runs the Vite development
entry with the framing test's broadcast observer. It projects the ball, both
blades and selected joints, then hit-tests those points against the actual controls.

Open a size's `report.json` and compare `036-view.png` with `036-court.png`.
The first is the game as played. The second hides only the touch layer for
one screenshot of the same submission. A touchscreen tap on Serve after tick
12 must enable Drive. The controlled display clock samples ticks 12–144 every
50 ms. No simulation inputs, poses or game modules are substituted in release.
This clock cannot measure real-time frame rate or input latency.

Both sequences must pass the existing playfield contrast and motion checks.
The probe rejects stale ticks, moving control bounds and changes of 12 RGB
levels or more outside the control boxes within a pair. Across successive
ticks, it counts pixels changing by at least 24 levels in any channel on
the isolated court. A change below 12 in every channel in the played view
counts as suppressed. Two consecutive intervals with the same control
suppressing at least half the moving pixels and at least 5% of its rounded
box trigger a failure. These are QA thresholds. A still object can escape
this test, so the projection run also fails on any covered subject centre.
The runner saves all requested views before returning nonzero for occlusion.

### Integrated findings on `8f98c201`

Chromium 156 with SwiftShader reproduced the following on the opening serve.
The example commands return nonzero on this build because they include affected sizes.

| CSS size | Release observations | Independent development projection |
| --- | --- | --- |
| 375×740 | At most two suppressed pixels per control per interval | No covered centres |
| 375×741 | Back and Base hide leg movement. Base suppresses 456 of 461 moving pixels from tick 36 to 48 | Base covers the near right foot in all 12 samples |
| 480×320 | Top hides motion in all 11 intervals | Top covers the near blade at ticks 12, 24 and 36, the right hand through 60 and the left foot throughout |
| 640×360 | No suppressed pixels | No covered centres |

The one-pixel portrait change moves spin controls up from below the shoes.
All 72 isolated controls layout cases passed, including those two heights.
The game needs both checks. At 375×760 the almost stationary foot still fell
under Base in every sample despite only one interval crossing the pixel threshold.
At 540×320 Top repeatedly suppressed motion without covering a sampled centre.
Review the paired images to identify the object. A pixel difference alone cannot do that.

The existing [screen detector](../reference/screen.md) measured 31.58% table
width at 640×360, within the [ledger's](../reference/observations.json)
31–32% broadside range. The portrait and narrower landscape tests use no
assumed reference framing. Physical devices and hardware GPUs remain unverified.
