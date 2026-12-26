# Department 15 · Broadcast cameras

## Integration

Use `createModule(ctx)` from `src/broadcast` in the regular studio loop. Pass the
unparented perspective camera with default zoom and vertical up. Send resize
before the first frame and scoring events before the corresponding frame.
No additional scene, renderer, DOM, controls, clock or simulation is created.
The returned object also supports `setView('player' | 'court' | 'broadcast')`, `shot`
and `setInsets({ top, bottom, left, right })` using fractions of the canvas.
Default broadcast coverage uses the sideline at aspect ≥1.15 and a
down-table mount on narrower displays. While resizing it holds the sideline
until aspect falls below 1.10 to prevent cuts from toolbar movement. At launch, `?camera=court`
forces the down-table mount and `?camera=player` follows player 0.
Default insets are 8% above, 6% below and 5% on the sides. The winner shot is
eligible 48 ticks after a point or 132 after a game or match. Restart cancels it.

For a point highlight use `createReviewReplay(read, oldestTick, pointEvent)`
when the engine exposes replay. The host reader calls
`wasm._tt_engine_replay(tick, 1)` and returns a fresh `decode(wasm.HEAPF64, ptr)`
for each nonzero pointer, otherwise undefined. Only the preceding four
seconds and decision tick can be read. Supply the oldest retained tick or
a later isolated rally start. The clip can be skipped if a stroke or result
is unavailable. Drop it on reset. No live recorder is needed on this path.

Alternatively use `new ReplayBuffer<Snapshot>(960, structuredClone)` and
`record(state.tick / HZ, state)` on each tick. Pin a clip with
`createPointReplay(history, events, pointEvent)` using the complete event tape,
or `createReplay(history, paddleEvent)` for a specific stroke.
A clip exposes duration, impactTime and `frame(elapsedSeconds)`. Hold simulation at a scored point and keep the HUD on live data.
Call `const pose = director.selectFrame(live, {clip, heldTick, elapsed})`
with elapsed seconds and the original pause tick, then pass that same pose
to the visual layers and `director.frame(pose)` in order. For a skip, omit
the second argument. A changed tick, live play or end of clip returns live
state. The host resumes simulation and handles replay controls. Replay is opt-in so it cannot advance or
overwrite the authoritative state. The unit tests live in
`tests/broadcast/broadcast.test.ts`. In a build with native competition,
review and the UI, run `npm run release` then `node tests/broadcast/replay.mjs`
for an independent Chromium cut sequence. The calibration engine lacks
the required scoring events and replay cursor.

## Iteration 1 · Stable coverage and replay time

- Tested on contract revision `103eb86`, Three r180. `npm test` passed 11 tests.
  `npm run build` passed. A headless Chromium run loaded the Vite root, then
  imported the studio module into that page. The root only displayed build
  information and did not mount the game at this revision.
- Projected both ends through seven aspect ratios from 9:19.5 to 32:9.
  Every corner of the ±1.8 m by ±2.65 m, 0–2.05 m player volume stayed
  inside the specified margins. At 16:9 the vertical FOV was 28.32° and
  the near table edge occupied 19.21% of the width. A synthetic 501-sample
  replay advanced monotonically through three angles.
- These are authored settings and computed projections. No source footage
  was available for calibration. Next, test dynamic framing during wide
  recoveries and close-up subject tracking, including narrow displays.

## Iteration 2 · Net visibility

On the initial branch revision `b0f0b69`, Chromium WebGL renders with a 3D
test court and standing pose proxies showed the near head covering the net.
A 1.72 m offset trial skewed the end lines while the head still crossed the
tape. Raising the eye to 6.35 m with a 1.05 m offset separated the head from
the net in the 768×432 and 270×540 views. The regression check requires a
gap above 0.035 normalized device units for a 1.82 m crown at 1.86 m depth.
All 12 tests and type checks passed. Tradeoff: the near edge is smaller.
Next, handle recovery movement outside the default volume.

## Iteration 3 · Recovery tracking

The 3.9 m retreat lost the near player's feet below the frame and the
270×540 composition wasted vertical space. Added projected body and lob
bounds, a tighter portrait dead zone, immediate expansion and a 0.65 s
release time constant. Chromium WebGL now shows both shoes in the retreat
at NDC centre y = −0.809 and a portrait FOV of 40.84° (formerly 58.36°).
The 16:9 ordinary rally stayed at 29.08° over 199 synthetic ball positions.
13 tests and type checks passed. Next, address the shoulder camera occlusion.

## Iteration 4 · Player view

The original player view put the near arm against the ball in the central
test and left the camera behind on deep retreats. Elevated the shoulder,
followed depth and lateral motion with 120 ms exponential smoothing, and
protected the strike volume. A portrait trial required 109.18° vertical
FOV. A higher, more distant portrait mount reduced that to 69.30° with
the same left reach. Inspected Chromium WebGL at centre, wide reaches,
deep recovery and portrait. 14 tests and type checks passed, including
equal lateral convergence at 30 and 120 Hz. Next, keep the incoming ball
inside the slow-motion replay.

## Iteration 5 · Replay focus

A fixed impact insert projected the incoming ball at NDC x = 1.420, outside
the picture. Reframed from a longer oblique angle with two-subject zoom
and time-weighted pan, leaving a stable 20 ms window centred at impact.
The same incoming sample now projects at x = 0.739. Inspected Chromium
WebGL contact, lead-in, follow and portrait views. 15 tests and type checks
passed, including shuffled seeks through a 14 m/s synthetic return on
three aspect ratios. Next, improve winner framing and prevent cuts on
short stoppages.

## Iteration 6 · Winner composition

The initial winner view centred the body with excessive headroom and
the distance-compensated FOV concealed the push-in. Offset the target
toward play, protect the crown and change the crop over 2.5 seconds.
Chromium WebGL checks of both ends, portrait and the completed push
showed an inward-looking composition. At 640×360 the far proxy's top
edge moved from about row 94 initially to 71 on cut and 61 after push.
17 tests and the production frontend build passed. Tests verify more
than 7% subject growth and cancellation for restarts during the hold.
Next, verify the camera on the integrated scene when available.

## Iteration 7 · Integrated serve visibility

A disposable app composite with architecture 5757bbf, engine 7359e64,
animation c2619b3, characters 1d1e3e7, arena e93c622 and the current
render, lighting, materials, controls, physics, match, AI and UI modules
showed a hidden ball at rest. Ray tests from the master to offsets
x = −20/0/+20 mm and y = 0/60/180 mm around the near serve position
cleared the skinned athlete on only 3 of 9 lines. These samples check
a static pose, not an inferred trajectory. Changed the tracked mount
to (−1.75, 6.45, 6.18) m and tightened its normal action volume. All
nine lines cleared. A 24°/s zoom return limit controls extreme retreats.

Chromium at the composite entry showed the ball before, during and
after a keyboard-triggered serve under stepped animation frames.
Emscripten 4.0.10 release and the normal browser entry test passed
at 960×540 (tick 192, 100% lit centre) and 390×844 (tick 464, 99.36%).
Inspected the rendered views. Native playback speed, paddle visibility
and a complete match are not established. The branch in isolation passed
18 tests and its production build. Next, expose the optional player
camera at the browser entry and inspect it on the integrated court.

## Iteration 8 · Sideline framing

The participating camera was useful for inputs but incompatible with the
primary broadcast composition. Studio-supplied observations of a 640×360
wide shot put the near table edge at roughly 31–32% of frame width and
the table at 53–67% of frame height. The target athlete height was 25–30%.
These are approximate visual observations from the director. Local source
decoding remained unavailable. The lens and mount below are a possible
reconstruction, not estimates of physical camera equipment.

A 12 m sideline offset, 7.2 m eye height, 1.31 m aim and 21.435° vertical
FOV produce 31.5% width, 52.9–67.0% height placement and 28.4% height for
a 1.65 m upright proxy. In Chromium on the composite app, both athletes
remained in frame and the net stayed centred at setup and across the
keyboard serve, contact and crossing. The actual near edge occupied
approximately 302 of 960 pixels. No umpire or paddle model was visible in
this composite. 23 tests and the branch build passed. Next, check
scoreboard clearance when the left athlete retreats toward camera.

## Iteration 9 · Scoreboard clearance

Keyboard diagonal movement in the integrated 960×540 match hid the left
shoe at tick 94 and both legs at tick 219 behind the lower-left score.
Added a pitch constraint from the projected camera-side shoe and a
360 ms return. Retained the original centred shot at the neutral pose.
In the repeated Chromium run the lowest shoe ended around pixel row 409
then 367, above the scoreboard starting near 426. The 61-pose diagonal
sweep keeps the tested left shoe above the bottom 23% at 16:9 while
retaining the far athlete. 24 tests and type checks passed. Next, test
the actual paddle and optional camera in the updated application.

## Iteration 10 · Player view in the match app

Retested with architecture 09a1d75, character b70cae8, animation f85db34
and UI 0f3a479. Paddles were present. The right-shoulder view hid the
ball. A low left trial recovered the toss but hid the paddle at rest.
The revised higher mount looks over the service hand. A separate
frustum bound protects the opposing head. Chromium entry with
`?camera=player` showed the near ball in the palm at tick 0 and clear
of the head during the toss at tick 47. The near blade was partly
occluded at rest and visible at tick 109. The 16:9 regression test
requires >0.15 NDC horizontal separation of the ball and blade centres
at setup and at least 8% headroom for a 1.75 m receiver. 25 tests and
the branch build passed. Next, test a full point and tune reaction cuts
to the actual duration of the break.

## Iteration 11 · Point pacing

A direct WASM serve produced a point at tick 408 and returned to ready
at 648. A 132-tick hold left only 0.45 s for the ordinary winner insert.
Reduced the hold to 48 ticks for points, preserving 132 ticks for game
and match breaks. The same one-second break allows 0.8 s of coverage.
Stepped the integrated Chromium app at 640×360 from a keyboard serve.
The programme stayed wide through the score at tick 438, showed the
winner and paddle at ticks 485 and 579 and returned to the master by
tick 673. The score graphic stayed clear of the winner's face. Branch
build and 27 tests passed. The separate automatic entry test on the
previous version timed out under concurrent software rendering.
Next, check replay history continuity at serve reset and score changes.

## Iteration 12 · Replay lifetime

Replayed a native serve with a 0.4 s hit. Overwriting the ring moved
the saved contact to 1.470833 s and clearing it raised an exception.
The browser fixture additionally caught an illegal receiver on
`structuredClone` that Node accepted. The recorder now invokes the
copy function unbound. A clip holds the immutable references in its
time range and the adjacent samples required for interpolation.

The same WASM serve retained the 0.4 s hit after both overwrite and
clear. Chromium loaded the app, then a separate replay fixture mounted
the original arena, lighting, athletes, paddles and ball and rendered
the approach, contact and follow after clearing the live history.
Inspected all three WebGL views. The approach was readable but the
contact cut clipped the top of the head and the follow was close to
the screen edges. This fixture does not add a playback button to the
app. 30 tests and branch build passed. Next, protect the two players
in the follow shot and make the contact crop intentional.

## Replay 1 · Shot composition

After the buffer fix, the native serve fixture at impact clipped the
athlete's head and the follow cropped the nearest shoe. Added player
volume checks to approach and follow, moved the follow mount back
0.9 m, and reduced the contact half-height to 0.285 m to isolate
the ball, paddle and hands. Checked all three 720×405 Chromium WebGL
views at the same replay offsets. Both shoes now clear the bottom in
follow. The contact field of view changed from 12.15° to 6.55°.
32 broadcast tests and the composite type check passed. Next, reduce
zoom variation during the close-up for fast strokes.

## Replay 2 · Zoom stability

A fixed close-up window produced a 7.13° to 33.91° FOV range and
up to 0.94° change per displayed frame on a synthetic 17.33 m/s
return at 60 fps. The speed is a stress input from the reference
department's caption summary, not a measurement of this sequence.
Scale source duration to approximately 0.46 m of travel on either side
of the hit, then remap that time to 1.4 s of playback when available.
Across 5.2, 6.25, 12 and 17.33 m/s straight returns the FOV now spans
7.13° to 7.29° with peak change around 0.01° per frame. Inspected
Chromium before, during and after contact and at the follow cut on
the real WASM serve. 36 broadcast tests and type checks passed.
Next, interpolate player and blade poses during very slow playback.

## Replay 3 · In-between poses

Only 14 unique blade positions appeared over 83 sampled display frames
of a fast 17.33 m/s synthetic replay when the caller selected the
previous pose. Added a detached display snapshot that interpolates both
players, uses shortest-path quaternion interpolation for paddles, and
does not blend across restarts, score changes or missing ticks. The
same sweep produced 83 distinct blade positions. The Chromium fixture
rendered the WASM service paddle at −25, 0 and +25 ms of presentation
time with a constant 6.55° lens. 39 tests and type checks passed.
Next, trim replay edits that cross a previous or following point.

## Replay 4 · Source boundaries

The serve clip included a ready pose before the first live tick and could continue into another score or over missing samples. Bound each edit to a contiguous rally around the actual recorded contact. A deliberately broken 240 Hz stream trims to ticks 211–276 and rejects all three absent or invalid hits. All 40 local tests passed. Inspected Chromium/WebGL start, contact and end in the combined native serve fixture. The new start shows the ball by the serving hand with both players visible, the contact clearly shows blade and ball and the last pose holds the court. Next check timestamp arithmetic at edit boundaries.

## Replay 5 · Contact precision

Over 144,000 240 Hz ticks, repeatedly adding the fixed time step produced 28,329 later timestamps than direct tick division. The old floor lookup could land one tick early and reject a valid hit. Match within 10 ns on either side, verify the integer tick and return its exact recorded time for the contact frame. All 41 tests passed including first-order drift at 600 s and contact at the recording edge. In a Chromium run with a deliberate 1 ns offset, inspected the full-body approach, centred blade and ball at tick 96 (0.400000001 s), then the ball crossing toward the net with both athletes in shot. Next make the replay browser check reproducible.

## Replay 6 · Browser reproduction

The unit suite alone could miss a broken engine-to-camera path. With the shared app, native engine and Playwright installed, run `npm run release` and `node tests/broadcast/replay.mjs` from the repository root. Set CHROME for a custom Chromium binary or CAPTURE to an external path prefix for inspection. This requires a real engine with paddle events. The fallback static calibration engine cannot supply them. The script presents one Vite root frame then swaps in a separate replay scene using the app's ball and paddles plus the available court, light and player modules. It does not add replay controls to the app.

The combined build rendered 165,006 triangles on approach at tick 1, 164,322 at contact at tick 96 and 164,994 in the follow shot at tick 324. The ball centre returned to (0.04113, −0.02714) NDC after scrubbing back to contact. Inspected all three 720×405 views. The approach and follow frame both players and the contact insert isolates the blade. The local 41-test suite and production build passed. Next check overlay clearance with the integrated UI on narrow devices.

## Live framing 1 · Net visibility

In the 640×360 composite the exact broadside view projected both posts onto the same column, leaving open table between them. At 3.5° yaw the near edge sloped 6.1 pixels. A 2.25° fixed offset and 21.416° vertical lens separate the posts by about 5 pixels while limiting edge slope to 3.95 pixels. The table now covers 31.50% width with centreline edges at 52.92% and 66.97% height. The angle is authored for readability. These proportions use the director's observed ranges, with no claim of matching the original lens. Inspected the ready pose and the ball over the net at tick 188 in Chromium. Both players and the net read clearly. All 43 tests passed including both camera ends. Next check the enlarged scoreboard during retreat.

## Live framing 2 · Accessible score panel

On a 740×440 desktop view with large text, the score panel began at row 318. It covered the left shoe both at rest and on diagonal retreat. Observe the existing board and canvas using ResizeObserver, read rectangles only on layout changes, and increase foot clearance for a taller bottom panel. A 61-pose retreat stayed at least 1.79% above the panel. Chromium showed the shoe bottom at roughly rows 305 and 302 at ticks 31 and 172. All 44 tests and type checks passed. At tick zero the UI board was initially hidden and the first frame used the default clearance. Next address that first-frame jump, then constrain tilt near the arena edge.

## Live framing 3 · Opening-frame stability

Previously a 740×440 large-text view moved the near table edge about 25 pixels when the board became visible. Estimate the initial score rectangle from typography only until layout reports the actual bounds, including the compact footer for 640×360. Tune the margin to retain the default table height on compact broadcasts. Inspected opening and tick 31 in both layouts. Large-text views kept the athlete's shoe fully above the score, with less than a pixel of projected table motion in the initial-layout test. The compact near edge returned to row 241. All 46 tests passed. Next reduce unnecessary downward tilt when the player is clear of the board horizontally.

## Live framing 4 · Hold the shot during ordinary footwork

A 1060×450 diagonal move tilted the table even with about 100 pixels between the player and the score. The 568×320 landscape view also tilted toward the toe despite its top-mounted score. Project the left shoe before framing and smoothly release its extra lower margin once the overlay is clear. The revised 1060×450 shot kept the near edge around row 301 at tick 78. At 568×320 and tick 141, the table's near edge stayed around row 207, previously 176. Inspected both views through a keyboard retreat. All 47 tests passed including 40 stable camera-matrix comparisons. An additional 2,400 projected corners per layout showed zero lower-score collisions across five layouts and 227 upper-score collisions on the 568×320 synthetic sweep. Next protect the head in upper-score layouts.

## Live framing 5 · Headroom on short displays

At 740×320 with large text and A+S held, the left athlete's face vanished behind the score at tick 188. Constrain the pitch using the far edge of a 1.9 m subject and ease the camera back from either direction. On both 740×320 and 568×320 at tick 188 the head started at about row 132, below the score ending at 102. All 49 tests passed, including 202 simulated retreat and recovery poses. Repeated a separate static sideline sweep of 2,400 body corners per score rectangle at seven sizes. Upper-score intersections fell from 227 and 434 to zero, with zero across the five lower-score layouts. Those were synthetic sideline projections, not measurements of the players' exact contours. Next check down-table coverage on tablets and return from a resize.

## Tablet framing 1 · Landscape composition

The automatic 640×540 down-table view hid part of the near athlete under a large score during an A+S retreat. The ball was difficult to distinguish from the hand at rest, although the ray checks were clear. Use the existing broadcast mount at aspect 1.15 and above. Inspected the new 640×540 large-type ready pose and tick 141 through the same keyboard movement. Both athletes, the toss hand and shoes remained visible. The projected table exceeded 35% frame width across three tablet layouts. 52 tests passed. Next protect the explicit down-table view independently.

## Tablet framing 2 · Lower score clearance

In the explicit court view the larger score covered the left shoe and hip at tick 141. Balance clearance between top and bottom with a Three.js view offset, preserving the down-table axis. Clear it on return to another camera. Inspected the 640×540 large-type ready pose and the same retreat at tick 141. The near shoe ended around row 391, above the board starting at 414, and both full-body outlines were visible on retreat. All 53 tests passed including 61 down-table poses and exact projection restoration on a cut. Next check the upper score on short and portrait screens.

## Tablet framing 3 · Upper score clearance

With the large top panel at 568×320 the far shoulder grazed its right edge at rest. Extend the optical shift to handle either score position. In Chromium the top score ended at row 102 and the far athlete started near row 133. Inspected that view at rest and tick 141, plus the 390×844 portrait composition. All 56 tests passed, including 153 retreat poses across three sizes. The conservative clearance shrank the short-screen table substantially. Next fit the actual vertical extents to recover image scale.

## Tablet framing 4 · Recover shot scale

The upper and lower clearance correction applied a fixed lens shift. That wasted the space on the other side of the court during retreat. Use the projected high and low angles to fit the actual span, and shift only as far as necessary after zoom damping. With a 1.6 m displacement along both horizontal axes, near-edge width increased from 35.15 to 44.81 pixels at 568×320, 65.54 to 83.81 at 640×540 and 115.98 to 130.44 at 390×844. Chromium showed clear bodies above and below the score on both landscape retreats at tick 141. All 59 tests passed. Next verify that the optical shift cannot leak when a separate replay director takes over the same camera.

## Tablet framing 5 · Shared lens handoff

A new two-director regression failed because the replay inherited the optical shift from the live rig. Track shifts on the camera with weak ownership. Clear only a broadcast-owned shift on the first unshifted shot. The Chromium fixture now actively primes the lens before the replay rather than starting from a pristine camera. Inspected approach, contact and follow through the native composite. The impact returned to NDC (0.04113, −0.02714) before and after the rewind with no residual shift. All 60 tests and the branch build passed. Next verify rotations and abrupt screen-size changes at the app entry point.

## Tablet framing 6 · Resize stability

With a fixed width of 640, heights 550, 557 and 554 produced two unwanted camera cuts in three frames. Switching directly from a deep court retreat to the master also carried over a 62.06° lens. Keep the sideline through slight resizes down to 1.10 aspect and discard zoom memory on an actual cut. Chromium held the sideline through the first three heights, showed the down-table view at 590, then returned at 550. The explicit cut restored 21.416° immediately. All 62 tests passed. Next test this on the merged game with the latest player and UI geometry.

## Direction 1 · Eye line

In the native point-break sequence, the upper edge of the eye mesh varied from rows 198 to 233 at 960×540 as the player relaxed. The profile angle also hid the far eye. Follow the optional animation head joint from a three-quarter camera and retain a root-only fallback when no rig exists. Nine skinned-mesh samples between ticks 576 and 764 now span rows 186–194 and the projected eyes are 38–44 pixels wide instead of 24–28. In Chromium after Space, both eyes read at ticks 611 and 721 and the master returned by 783. All 64 broadcast tests passed, including both winners over 45 poses each. The three-quarter crop is authored from the director's qualitative close-up findings. Next check small-screen score and point graphics around the winner.

## Direction 2 · Portrait face clearance

At 390×844 the first face crop retained almost the whole athlete, with 125 pixels of unused space under the point banner. Limit the portrait lens expansion and use the measured score and point-title bounds to protect the crown. The 390×844 tick-611 reaction now shows a head about 153 pixels tall with roughly 62 pixels between title and hair. A second native browser run at 390×480 and large text placed hair at row 184 under a title ending at 167. All 67 broadcast tests passed. Arms and paddle can extend outside a tight portrait insert. Next refine tracking during an actual retreat without adding motion to routine exchanges.

## Direction 3 · Sideline tracking

The fixed axis left both athletes weighted toward the left during a deep diagonal retreat. Use a 2.18 m neutral zone, then ease the aim toward the retreating end by at most 0.33 m, adding up to 1.35° lens width before existing safety framing. The reference observation was a gentle widening on retreat. These bounds are authored. In the Chromium D+S sequence the net stayed near centre at tick 94, then moved about 8 pixels right at 188. The toe remained above the score. At a sustained 3.5 m retreat the synthetic net displacement matched at 30 and 120 Hz to eight decimals in NDC. All 68 broadcast tests passed. Next join the point cut, replay timeline and live return in one browser fixture.

## Direction 4 · Live handoff

The native integration fixture ran only the replay rig, leaving the transition and restoration untested. Added opt-in director.selectFrame for hosts holding the current score. Stale ticks, a different object, resumed play and clip end cannot take the replay camera. Inspected the animated reaction at 579, approach at 1, contact at 96, follow at 323, scrub at 96 and live sideline at 579 in Chromium. Impact returned to NDC (0.04106, −0.02713). All 69 tests passed. Playback controls in the shared app remain a host integration step. Next check which stroke this clip presents.

## Direction 5 · Decisive stroke

The initial cut followed the tick-96 serve, ending at 324 and omitting most of the return. Added createPointReplay to select the final paddle event before a recorded point, rejecting lets, missing decisions, gaps and prior rallies. At 720×405 in Chromium the instant of the return at 299 showed the white ball on the red paddle at NDC (−0.03426, −0.01303), identical on rewind. Follow reached 523, immediately before the floor call at 525. All 71 tests passed. The ball ends near the lower-left score area. Next protect this part of the shot.

## Direction 6 · Score-safe replay

Mounted the actual HUD and held its state at tick 579 across every replay sample. At 740×440 the landing ball centre was only 3.8 pixels above the panel. Two new tests failed with clearance under both approach and follow. Used the measured panel geometry to shift and fit the two wide replay shots independently of the contact insert. The re-rendered ball centre at tick 523 cleared the panel by 29.8 pixels, with the unchanged live score visible at all five cuts. All 73 tests passed. A 60 Hz projection sweep found the follow lens changing as fast as 43°/s. Next reduce the pull-back toward the floor.

## Direction 7 · Landing stability

The return near the left sideline was zooming from 32.78° to 49.29°, with the near table edge moving up to 3.88 pixels per 60 Hz sample. Pin the ball endpoint once, compose toward that location and include it in the bounds before the follow cut. All 81 samples in this native shot now share a 42.66° vertical field with no projected table movement. The 740×440 Chromium landing showed both full players, a clear white ball and an unchanged score. All 74 tests passed. Next remove the need for a second live history when a native replay cursor is available.

## Direction 8 · Native cursor

Live snapshot copying duplicated the engine's history. Added createReviewReplay to read up to four seconds from the native cursor only when requested. A new test also exposed an 800th-tick approach marked 799 by rounding. Snap only near-exact endpoint fractions between contiguous poses. All 76 broadcast tests passed. The 740×440 Chromium fixture read 526 native packets from ticks 0–525. The next live packet matched a control engine which never sought. Inspected reaction, approach, contact, follow, scrub and the return to the scored sideline. The ball at the end of replay was 31.9 pixels clear of the score. The non-playing ball on the floor after return to live can still be behind the score. Next verify replay with the common application clock once the host exposes its playback controls.

## Portrait 1 · Down-table scale

At 390×844 the near table edge measured 130.44 pixels despite substantial unused vertical space. A ray check from the opposite shoulder hid the toss, so the camera stayed on its original side. Reduced lateral displacement and used a horizontal optical shift for portrait coverage. In Chromium at 0, 47, 94 and 188 the toss and net crossing read more clearly. The table now spans 175.24 pixels at the near edge. In a sampled native serve the character no longer blocked the ball centre at tick 112. The blade still crosses it from ticks 94 to 105. All 79 tests passed. The net now sits 34 pixels left of centre. Next rebalance this composition.

## Portrait 2 · Service balance

A single full-height court box shifted the centre of the net to x=161 on a 390 pixel phone. Replaced it on portrait displays with a centred service lane and separate moving player limits. The centre is now at x=192, the near edge spans 200.40 pixels and the lens held through a 25-sample toss. Verified 0, 47, 94 and 188 in the browser. The ball separates from the shoulder on the toss, with a natural obstruction at the stroke itself. All 80 tests passed. In an additional native retreat sweep a 0.999→1 aspect change moved the net by 115 pixels. Next remove the abrupt square-display transition.

## Portrait 3 · Square resize

A new one-pixel resize test reproduced a 116.65 pixel net jump. Blend lane dimensions and pan allowance through the tablet transition. All 231 consecutive heights passed the 1.75 pixel step limit. In the native right retreat the 0.999→1.000 change now moves the net by 0.25 pixels at 390 pixels wide. Browser inspection at 520×521, 520×520 and 520×519 showed a consistent angle during D+S recovery. All 81 tests passed. At 390×844 the net still travels up to 8.15 pixels per 60 Hz sample at the beginning of that retreat. Next smooth the initial pan.

## Portrait 4 · Pan onset

At the beginning of the native D+S retreat the net accelerated sharply sideways before the lens opened. Split the extra space between pan and widening as the first step leaves the static service lane. At 60 Hz the largest measured 390×844 step went from 8.15 pixels to 3.72 on the right and stayed at 4.11 on the left. Inspected the browser at 0, 63, 94, 141 and 235. All 82 tests passed. The wide field on the last frame still reduces the table to a small patch of the screen. Next test a longer lens and a higher mount.

## Portrait 5 · Field of view

On the full diagonal retreat the near edge fell to 78.02 pixels and the lens opened at 62.14°/s. Tested a longer throw at the same pitch in portrait. The 390×844 near edge now spans 206.10 pixels at rest and at least 86.11 in the measured run. The native peak fell to 45.20°/s. Inspected the opening and full retreat in Chromium and strengthened the scale assertions. All 82 tests passed. This intermediate mount reveals lighting hardware at the top during the deepest retreat. A ray check also found the waiting hand on the sightline at tick zero. Next lower or offset the camera to clear both.

## Portrait 6 · Hardware clearance

The longer mount admitted the 7 m lighting housing during a deep diagonal retreat. Lowered the mount and limited the upper edge against the nearest bank while retaining the far player's headroom. In a sweep of 60 camera cases the actual instanced lighting geometry passed from 21 views with passing frustum tests to zero. The body no longer intercepted the ready-state centre ray. The blade still crossed that ray at 94–106. Chromium at 0, 94 and 235 showed a clear truss-free foreground. The near edge reached 209.05 pixels at rest. All 83 tests passed. The longest step leaves too much foreground, so next check whether an under-bank camera can avoid that lift.

## Portrait 7 · Foreground balance

At native tick 235 the net sat around row 260 of 844, leaving the lower court empty. Lowered the mount to 7.14 m at phone aspect and used the end of the low lighting housing to constrain the lift. Inspected start, retreat and the late recovery at 390×844 in Chromium. The tick-235 net now sits near row 380. The opening near edge measures 207.23 pixels, its centre within 3 pixels of screen centre at net depth. All 60 instrumented lighting cases still excluded the banks, and 84 tests passed. A ready-state body obstruction was absent in the centre-ray check. The brief blade crossing remains. Next rerun the full browser checks with the newly merged engine, lighting, player, and arena modules.

## Flight 1 · Wide landing

A command sweep found a native 2.011 m return, with a strike at tick 399, peak 513, floor call 685 and ready at 925. At 800×450 the master lost 25 centre samples with a two-pixel margin. Follow live returns through their descent below table height. A Chromium fixture drives the app loop with commands, the real HUD and a second native instance. The sideline and down-table shots each kept every projected rally sample on screen. Inspected peak, descent, reaction at 750 and ready in both modes. At 684 a sliver of white still coincides with the near board in the sideline angle. All 86 tests passed. Next fix the optional player view which missed 206 centre samples at 390×844.

## Flight 2 · Player coverage

The shoulder view ignored the ball entirely. In the browser the two-pixel safety test missed 208 of 684 rally samples at 390×844. Pass the live ball to that mount too and release the widened field gradually. The measured misses fell to zero and the browser showed both the peak and descent inside the right edge. All 87 tests passed. At tick 925 the lingering point title hid the receiver's face. Next reserve this graphic during the return to service.

## Flight 3 · Receiver visibility

At the return to ready, the portrait point title covered the far face. Reserve the measured score and title in both down-table views and include the two full player bounds for the HUD-enabled shoulder camera. Inspected the native return and held point at 390×844. The title now clears the projected receiver crown by 38.5 pixels at tick 925. No rally misses or blocked ball samples. All 89 tests passed. Next clear the low sideline board at the end of the same shot.

## Flight 4 · Near-board occlusion

The tick-684 ball projected on screen but intersected the foreground barrier. Solved for a shorter fixed throw at the same projected table width. At 9.5 m out and 6 m high the low ray now clears 0.82 m at the board. Inspected the full ball above the near barrier, the peak and the return to service. Department 22's detector measured 31.56% ready width with 52.89–66.89% vertical bounds at 800×450, consistent with the director's broadside estimate. All 90 tests passed. The pull-back still reaches 72.38°/s and the table shrinks to 20.43% at landing. Next ease that move.

## Flight 5 · Landing pace

At 800×450 the abrupt zoom at the floor call hid much of the action's scale. Start a small tilt and lens move only 1.55 m out on the near side. Across the same native return the peak 16:9 opening rate fell from 72.38 to 12.33°/s. The browser render retained 25.30% table width at landing, up from 20.43%. Inspected peak and descent with the actual HUD, and all 91 tests passed. A subsequent 568×320 upper-board stress case still peaks at 72.54°/s. Next account for that layout.

## Flight 6 · Short landscapes

The high left score in short landscape limits downward tilt. Allow more lens lead as this constraint tightens. At 568×320 with a conservative top score, worst optical speed over the same native return dropped from 72.54 to 24.73°/s. Actual Chromium compact HUD at 513, 684, 750 and 925 showed the white ball just above the barrier before the point, both heads clear of the score in play, then an unobstructed winner face above the bottom point title. Zero misses or board overlaps. 92 broadcast tests passed. Next address player mode’s rapid zoom.

## Flight 7 · Release the pan

The 390×844 shoulder view peaked at 88.16°/s. Let it shift laterally like the court view. Both now release the principal point over 0.24 s when bounds shrink. In the same 240 Hz command trace with a top board, shoulder peak was 42.40°/s. The previous court net jump at tick 685 was 44.93 px, now 0.77 px maximum across the trace. Shoulder peak displacement 0.64 px. Chromium at 684 and 685 shows the two players, ball and table continuous across the call. 94 tests passed. The title arrives very close to the receiver’s hair on that first frame. Check its layout timing next.

## Flight 8 · First frame of the result

A delayed ResizeObserver let the first point frame land just above the receiver’s hair. Recheck layout once after the HUD processes the event and reserve a header on the shoulder view only. Generalizing the reserve to the court view exposed the lighting bank on deep retreats, so that version was rejected. Chromium at 390×844, tick 685, now places the projected 1.9 m receiver marker 38.95 px below the title (previously −20.88) and the court marker 41.26 px below. The visible winner face clears both overlays at tick 750. The shoulder movement trace now peaks at 37.70°/s and 1.23 px/tick. 94 broadcast tests passed. Next check whether the pinned point replay actually includes the landing.

## Flight 9 · Whole return in replay

HIGH=1 node tests/broadcast/replay.mjs exercises the same drive with a separate native review cursor and held official score. The ordinary 0.95 s stroke edit ended at tick 627, 57 ticks before the final rally sample. Point highlights now extend through 684 while individual stroke edits still end at 627. Chromium at 740×440 verified 686 packets, held 739, rewind to 399 and return to 739. 95 tests passed. Visual inspection still found the low barrier in front of the finish. Also the wrist intersects the table in the contact shot, outside camera ownership. Next adjust replay position to clear the barrier.

## Flight 10 · Clear line of sight

The low follow camera projected the landing inside the frame, but the near court board completely obscured it. Test the lower ball ray against the near board from the known endpoint and switch to a fixed inside corner at the cut when needed. In the 740×440 high replay Chromium now shows the ball around (687,262) clear of both court hardware and the score. Both athletes remain in frame and a 60 Hz sweep kept follow FOV at 48.1°. 96 broadcast tests passed. Follow on a phone still reaches a very wide 116.8° vertical field. Inspect the portrait review next.

## Phone review 1 · Approach

PORTRAIT=1 HIGH=1 node tests/broadcast/replay.mjs now checks replay at 390×844 and the actual wide master on exit. The baseline approach included ceiling lights and a near barrier. Changed the approach mount only as the screen narrows. Browser inspection of the native replay at tick 99 shows the near board and lights out of shot. The near and far 1.9 m vertical markers increased from 156 and 118 px to 215 and 152 px. Vertical FOV decreased from 77.7 to 57.9°. 97 tests passed. At the opening instant the ball is hard to distinguish from the near athlete. Check direct line of sight next.

## Phone review 2 · Opening sightline

A view over the near back concealed the service at tick 99. Orbit to the other end along an arc as aspect narrows to portrait. At the same 390×844 native opening the white ball is just ahead of the blade. The browser fixture now casts a ray through the actual skinned meshes. Neither player blocked the opening ball centre. This checks player geometry only, not blade occlusion. A resize sweep in 0.01 aspect increments keeps the position change below 0.35 m. 98 tests passed. Next remove the large ceiling area and excessive lens width in follow.

## Phone review 3 · Follow

The 116.8° phone lens compressed the far player to a 64 px vertical marker and showed two overhead banks. Blend toward a longer down-table mount as aspect narrows, aiming partway into the landing side. The same 390×844 browser follow now shows the white ball at right clear of the receiver, no overhead banks and 165 and 111 px player markers with a 73.3° lens. The ordinary follow improved from 100 and 94 to 158 and 237 px. Both native replays passed camera rewind and held-score checks. 99 tests passed. The portrait contact still places part of a face under the score and the lens changes rapidly through impact. Inspect those next.

## Phone review 4 · Insert composition

The phone score overlaid the near athlete’s face. The overhead insert now prioritizes the ball, blade and playing surface. Browser inspection at impact 399 shows the ball around (202,366) above the blade with the face out of the score area, unchanged on rewind. The hand and blade still intersect the table in this native pose. Camera work cannot correct that geometry. 100 tests passed. There is still an optical surge from about 12.3° to 16.4° in the 60 Hz contact sweep. Check how much field is allocated to the moving ball.

## Phone review 5 · Ball versus blade

The moving ball carried the same 140 mm envelope as the striking hand. Interpolate to 45 mm around the ball on a phone and reduce the contact pan. This retains the blade allowance at impact. At 60 Hz, the native high insert’s field varied 12.3–13.8° instead of 12.3–16.4°, peak optical rate 9.6 instead of 13.8°/s. On the routine replay the range changed from 10.9–15.1° to 10.9–12.2°. Chromium at 390×844 now also samples 0.66 s past impact. The outgoing ball is clear on both replays and rewinding restores the contact projection. 100 tests passed. Next inspect intermediate display shapes, where blending toward the inside corner can shorten the camera throw.

## Phone review 6 · Tablet contact

WIDTH=630 PORTRAIT=1 failed the departure check on the ordinary return. At 630×844, only part of the portrait angle remained and the lens jumped 1.94° between the impact and departure samples. Apply the overhead geometry through a wider range of aspects, independently of the approach and follow. Chromium showed the white ball clear on red rubber at tick 299, then separated from the blade at departure. The difference fell to 0.63°. All 100 tests passed. The following shot used 90.08° and showed trusses along the top. Improve interpolation between the follow mounts next.

## Phone review 7 · Tablet follow

A linear interpolation between opposite ends shortened the lens throw and produced 90.08° at 630×844. Interpolating radius and angle instead gives 67.3° in the same routine review. Chromium showed both athletes, table and landing with less rigging along the top. The far vertical remained above the floor ball and clear of the score. The new regression sweep covers both ends and 55 widths, with throw above 5.75 m. 101 tests passed. Next check these replays against the latest native trajectory updates.

## Phone review 8 · Recalibrate the native fixture

After the simulation update, the previous command peaked below 1.26 m. A new command sweep found a four-stroke point with 2.746 m apex. Run a native prepass to select the inspection ticks for high and WIDE=1 shots, then deliver commands again through the host loop. At 800×450, the high ball was visible at 671, left of the player at 875, and the near winner clear of the title at 941. No live misses or score overlaps. The 390×844 replay read 877 native packets, rewound to hit 528, included pose 875 and resumed the held display at 930. 101 tests passed. The new far-side hit leaves a chin near the score. Check this against the coordinated baseline and verify the whole high trajectory.

## Phone review 9 · Current integrated point transition

On the coordinated 956c56e build the high return landed behind the near player. A 240 Hz trace with a representative top board showed vertical net jumps of 79.54 px court and 33.97 px shoulder. Reserve a result strip as the ball comes deep and decay the vertical shift with the pan. The same trace gives 0.54 and 0.52 px. Browser with the actual UI measured 0.57 px court and 0.56 px player at the call, with both heads clear of the title. No missed live or score-covered centre samples. 103 tests passed. The player lens still peaks at 106.92°/s during descent. Address late widening next.

## Phone review 10 · Deep lob tracking

Begin opening from the body fit as the return travels behind the near player, with a 1.15 m maximum retreat on the portrait shoulder mount. Preserve exact coverage when the real descent exceeds that lead. In the same native 240 Hz trace peak lens speed fell from 106.92 to 41.73°/s in player and from 68.73 to 34.84°/s in court. Chromium showed the floor ball below both complete athletes at tick 875, the winner clear at 941, and a readable restart at 1116. Vertical shift at 876 was 0.49 px court and 0.59 px shoulder. 105 tests passed. Next check the compact landscape HUD and replay aperture through the new high arc.

## Phone review 11 · Compact high arc

The new 2.746 m lob overlapped the compact score for 93 native ticks on the actual 568×320 HUD. Estimate its top rim from the fixed mount and start tilting up before the ball reaches the panel’s right side. Chromium at 671 now shows the white ball about 11 px below the score, both complete athletes and the umpire. The near winner clears the upper-left score and lower result strip at 941. Zero live score intersections and zero off-frame centre samples, 106 tests passed. A separate 960×540 release capture measured table width 31.59%, y 52.78–66.85%, close to the reported 31–32%, y 53–67% reference. Next validate the exact CI head and inspect angle stability through the full mobile review.

## Review stability 1 · Player motion

On the current native high replay the 390×844 approach contracted from 59.0° to 54.9°, peaking at 38.3°/s as the receiver shuffled. The wide 740×440 follow also changed by 3.2°. Visit the pinned source packets once per angle, including both interpolation endpoints, and keep a separate swept position box per player. At 60 Hz the sampled high approaches and follows at widths 390, 630 and 740 showed zero lens variation to 0.1°. Chromium on the phone showed the ball clear above the table in the opening and at the far end on landing. 107 tests passed. Next inspect hidden contact and trajectory moments between the isolated browser samples.

## Review stability 2 · Receiver obstruction

SCAN=1 in the replay fixture now checks the actual animated meshes between rendered cuts using camera rays at 30 Hz. The high phone follow lost five of 64 samples to the receiver at ticks 850–871. Inspected the occluded frames. Select a high camera behind the landing when the known finish is deep and close to the centre line. Chromium at 390×844 and 630×844 showed the white ball in the foreground well below both players. The new ray counts were 0/64 for each follow. 108 tests passed. This ray check covers players only, not blade or table occlusion. Two approach samples remain obstructed on each mobile size.

## Review stability 3 · First exchange

The phone approach had two ray intersections at ticks 292 and 298, and the tablet two at 272 and 279. Increase camera height progressively as the display narrows, retaining 2.88 m landscape height. Browser inspection on both 390×844 and 630×844 showed a clear white ball and both players. No athlete blocked the ball-centre ray in the 46 approach, 42 insert or 64 follow samples of either high replay. SCAN=1 now guards all three high shots. 109 tests passed. The high desktop contact lens still varies 2.68° across the stroke. Inspect this separately from the mobile sightline.

## Review stability 4 · Desktop insert

The 740×440 high insert still varied 2.68° over 42 samples. A small ball no longer triggers a second blade-sized allowance on desktop and the camera follows one third of the separation. Browser inspection at 528 and the departing ball showed both blade and ball inside the picture. The 30 Hz high scan measured 0.74° variation, no athlete intersection and a fixed approach and follow. SCAN=1 now limits the desktop contact variation to less than one degree. All 109 tests passed. The departure moves into the upper left, so inspect the compact score in review as well as in live play.

## Review stability 5 · Upper-left score

At 568×320 the high return left the blade behind the upper-left score for 12 of 42 contact samples. Give a rising, left-bound exit space to the right of the measured board, without changing a descending ball or desktop lower score. SCAN=1 SMALL=1 HIGH=1, repeated with LARGE=1, recorded zero intersections at both scales. Chromium showed the entire ball next to the score with a separate visible blade at departure. Contact variation was 0.68° on both sizes. 110 tests passed. The large-score follow still changed by 4.77° as the ball climbed. Include the high arc in the pinned framing next.

## Review stability 6 · Aperture through the apex

The large-score 568×320 replay lens changed by 4.77° while climbing. Record the highest ball pose with the swept player ranges, including an extra radius to account for changing depth. Keep the exact per-pose fit for other trajectories. The same 64 follow samples now have zero field variation. The inspection fixture captures the maximum sampled ball and guards fixed-shot variation below 0.1°. Actual Chromium showed the ball just below the header around (247,121) at apex and clear on the floor around (113,273) near the finish. All 152 high samples were clear of score and athlete geometry. 111 tests passed. Next verify the routine exchange at multiple shapes and address the remaining exit obstruction.

## Review stability 7 · Routine exchange

The phone lost one of 41 follow samples to the near shoulder at tick 314. Raise and offset the portrait mount for ordinary central returns, leaving the wide and deep alternatives intact. All 128 samples in the 390×844 routine clip cleared the animated players and score. Chromium showed the outgoing ball just left of the striker’s head and the floor miss left of the table. 111 tests passed. Next check replay at the wider lateral miss and tablet widths.

## Review stability 8 · Wide miss

The replay check only requested routine and high points. During a fixture edit one tablet invocation labeled high actually returned the routine point at tick 525. Add WIDE=1 for the same lateral stroke used in live tests. Validate the destination and rally height against the requested scenario before counting samples. Re-ran high on 630×844 with decision 876 and all 152 samples clear. Chromium on wide showed the ball in the right foreground on 390×844, 740×440 and 568×320 large score, with the blade and white ball visible in the insert. No athlete or score intersections across 135 samples per size. At tick 786 the wide endpoint is 2.68 m from the centre line. 111 tests passed. The high tablet finish at 79.7° shows excessive empty floor on the opposite side. Next evaluate an asymmetric crop.

## Review stability 9 · Off-centre finish

The tablet high shot spent 79.7° on a symmetric field including unused floor. Allow an off-centre projection on the pinned follow cut. Rewind regression checks the projection matrix against the apex. On 630×844 the high and routine angles narrowed to 72.5° and 57.8° from 79.7° and 66.6°. The high on 390×844 narrowed from 62.9° to 58.4°. Browser inspection showed the ball clear on the left foreground floor and the players larger. No score or athlete intersections in 152 high samples on either screen or 128 tablet routine samples. No sampled field variation on the follow. 112 tests passed. Next verify the updated host loop on the integration baseline.

## Review stability 10 · Integrated engine 8c8f392

After the engine update the old high command stopped at 594 with only a 1.26 m peak. The old wide shot landed near x = −0.20 m. Recheck with a swing at 401 (0.5 aim Z, 1 power, 0.6 spin) for a 2.983 m lob at 682, deciding stroke 529 and point 897. The separate 396 stroke at 0.75 power now lands 2.12 m wide at 810. Native packets only, no pose injection. The new receiver blocked the opening at 286 and the desktop insert surged 1.17°. Raise the phone mount to 6.80 m with a smooth transition. Leave 45 mm more framing room on the insert with lower score. Chromium showed the ball beside the neck on the phone at 286, a tight margin of only a few pixels. All 156 sampled ball-centre rays cleared players and score at 390×844, 630×844 and 740×440. Desktop insert variation now 0.17°, with blade and departing ball inside frame. Wide baseline had 140 clear samples each at 390×844 and 740×440. 113 department tests passed. Next check the host release and confirm the calibrated paths across the live views.

## Review stability 11 · Lateral point call

On 8c8f392 the wide return landed beside the table at 810. The phone court crop moved 15.03 px vertically from 809 to 810 as the point banner appeared. Reserve banner space progressively on lateral exits as well as deep ones. At 390×844 the Chromium court run now measures 0.31 px movement, with no out-of-frame or under-score rally samples. Inspected both frames and confirmed the ball and players remain visible. The receiver clears the displayed title by 40 px. Regress both lateral directions. All 114 broadcast tests passed. Freeze handoff for integration review.
