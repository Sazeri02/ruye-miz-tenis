# Department 16 · Broadcast effects

## Integration

Use the contracts v1 factory `createModule(ctx)` from `src/vfx`. It attaches one group to the supplied Three scene. Call its standard event, frame, resize and dispose hooks. The module owns no render loop, gameplay state, assets, input or DOM. All meshes are procedural.

- The renderer owns the opaque 40 mm ball. The VFX shader adds depth-tested, partial shutter coverage just outside the ball silhouette. Exposure is 1/800 s in inserts and eases to 1/320 s for fast wide shots. The sweep is capped at 26 mm. It clears on contact ticks and outside rallies.
- Arena can read `effectsFor(scene)?.crowd ?? 0` for a delayed 0–1 reaction after a point. Use this as a blend weight. The arena owns spectator geometry.
- For an explicit replay call `effectsFor(scene)?.replay(rate, dipProgress)`. A rate of zero freezes exposure. Optional progress 0–1 gives a short dip to black, peaking at 0.5. Call `replay()` to resume live play.
- Character and venue adapters can supply `emit({ kind, origin, velocity, strength, seed }, tick)` on the same handle. Use SI world-space values, strength 0–1 and stable integer seeds. Only shed sweat from confirmed moving skin anchors, and only scuff a dusty floor at shoe contact. Contracts v1 has neither signal, so these channels remain opt-in. No table or paddle dust.
- Reduced motion suppresses all moving effects. The smaller CSS dimension below 480 px suppresses particles. Call reset on a timeline change. Backwards ticks clear the transient state automatically.

## Cycle 1 · 2026-12-26

Built against main 103eb86, Three r180. `npm test -- --reporter=verbose --silent=false` passed 4 tests including 10,000 updates under load averaging 0.012 ms CPU per update against a 0.25 ms budget. This excludes GPU work. `npm run build` passed.

At the Vite root in Chromium with software WebGL2, ran `(await import('/tests/vfx/screen.ts')).screen()` and `screen(390,844)` in standard and reduced-motion modes. At a fixed 1 m test distance the centre row grew from 48 to 78 pixels at 960×540 and 76 to 122 pixels at 390×844 for a 20 m/s lateral shot, within the 1.40–1.75 ratio budget. The moving shot cost one additional draw. Core white pixels were preserved and an opaque foreground blocker fully occluded the effect. Reduced motion matched the static width with no extra draw.

The app root currently displays the architecture banner. The screen fixture instantiates the public module in a separate Three scene. Live match integration and physical-device GPU timing remain unverified.

Next, verify shallow-angle depth intersections and distant shots, then tighten occlusion and culling with pixel regression checks.

## Cycle 2 · Depth at thin occluders

Inspected the cycle 1 build d93c7cc in Chromium at 0.45 m, oblique, behind a 1 mm occluder and at the end of the court. Two crescents leaked through a surface 19 mm in front of the ball centre. The 960×540 row test recorded red up to 119 on an expected 64 background outside the physical silhouette. Replaced the bounding-mesh depth with the sphere front at the midpoint of the visible shutter interval. The same centre row now stays exactly 64 outside the ball for both viewports. The close view retains only the physical front cap. Four tests and build passed. Next address the prominent constant-colour blur wings in the close shot.

## Cycle 3 · Camera-scale shutter

The cycle 2 macro shot showed broad wings extending beyond the lit ball. Changed the rectangular shutter to a triangular exposure and limited its projected span to 1.8% of viewport height, including oblique motion. This replaces the cycle 1 width target for close-ups. At 1 m the new 1.10–1.23 width ratio passed in both viewports (48→58 and 76→90). The 0.45 m insert added 8 and 12 total pixels, respectively. Reduced motion added zero. Reviewed both inserts, the oblique angle and a distant end view in WebGL2. Four tests and build passed. The underside still shows a faint pale edge under asymmetric light. Next make shutter colour respond to scene illumination.

## Cycle 4 · Scene lighting

Under a lateral key light, the previous shader gave identical peak red values of 63 on both sides. The new shutter shades its sampled sphere normal with Three ambient, hemisphere, directional, point and spot lights. The asymmetric light check now reports shadow/highlight values 8/60 and 8/57 against a required separation of 12. The pale lower rim disappeared in the close and oblique WebGL2 shots. The end view still retains the small white core. Four tests and build passed. The approximation omits shadow maps, area lights and environment reflections. Next remove redundant exposure draws for near-axial motion and subpixel sweeps.

## Cycle 5 · Subpixel and axial culling

At 20 m/s down the camera axis and 3 m/s across the view at 9 m, both shots spent an extra draw on coverage smaller than one pixel. Project the velocity using the current camera and drawing-buffer height, then skip sweeps under 0.9 px. Each fixture now uses one draw for the ball alone, down from two at both sizes. Reviewed head-on, wide and oblique views in Chromium. The head-on ball retains its sharp boundary. The lit oblique insert still receives the effect. CPU tests and build passed.

Current verification target is the public module in the Vite fixture. The next integration check is first-party live play once the app starts loading department modules. Further work can validate athlete detail on moving anchors and replay cuts with the broadcast consumer.

## Cycle 6 · Replays and trial integration

An explicit replay dip vanished when its first tick was behind the live playhead. Separate timeline cleanup now preserves the requested rate and dip. Simultaneous point, game and match events use the strongest reaction independent of event order. New regression failed on the old seek path and passed after the fix. Inspected 25%, 50% and 100% progress in Chromium, including a fully black midpoint at both viewport sizes. Five Vitest tests and frontend build passed.

A local integration copy tested VFX 8897fc3 with architecture ac62bfc, engine c7a117e, controls 9ca3274, rendering d1712b4, characters 426303d and broadcast 8c93ad7. Emscripten 4.0.10 release and the architecture entry test passed with WASM fetched successfully. The ready scene advanced to ticks 176 and 432 at 960×540 and 390×844. Observed the ready stance only. No updates were made to other department branches. Next check visible athlete detail at close and distant camera scales.

## Cycle 7 · Attached sweat detail

The pre-change close-up had zero changed pixels after twelve high-speed paddle events. Added a visual workload estimate per player from valid hits, smoothed by 90-second exponential decay. A compatible athlete-N skin mesh present before module creation supplies fully head-weighted forehead triangles. Up to 12 instanced beads follow the head bone with no skin material change. Incompatible rigs skip the effect. Reduced motion, low resolution and wide shots hide the detail. Loose droplets and scuffs remain opt-in.

Inspected the character branch 426303d in a Chromium close-up, a turned head and a 4 m view. At 600×400 and 0.55 m, twelve simulated fixture hits changed 128 pixels above three red levels and added one draw. The bead mesh is culled at 4 m. The close view also revealed overly regular placement at triangle centroids. Six tests and frontend build passed. Next vary placement across the actual skin triangles and check spacing.

Rebuilt the isolated Emscripten release with these changes. Entry test passed at both viewport sizes with ticks 176 and 448.

## Cycle 8 · Break up the brow pattern

The frontal close-up revealed two rows of beads tied to the rig tessellation. Switched to per-side deterministic area sampling within triangles and enforced 3 mm separation. The synthetic skin fixture checks that sites lie on the surface, span more than six distinct 0.1 mm height bins and respect minimum spacing. Chromium frontal and rotated views showed an irregular distribution, with 150 changed pixels at the same close camera. Six tests and build passed. Next remove the abrupt bead visibility threshold during camera travel.

## Cycle 9 · Distance fade

A direct transition from opacity 0.32 to hidden made a whole cluster appear in one frame. Smoothstep now fades the material between 650 and 1200 projected pixels per metre. The camera test measured 0.167 at 1.23 m and 0.000405 at 1.73 m, and both Chromium views were inspected. The unit test verifies midpoint and cutoff behaviour. Six tests and build passed. Next measure the shutter in the latest multi-department match build through keyboard serve.

## Cycle 10 · Wide-shot exposure and keyboard verification

The close-up fixture concealed a master-shot problem. Over five independent WASM serves (seeds 0, 2, 4, 6, 8 with aim X from −1 to +1 in 0.5 steps and power 0.76), the 960×540 broadcast camera culled the shutter on all 2,181 rally ticks with speed above 3 m/s. The revised adaptive exposure eases to 1/320 s for fast shots when the ball spans under 1.1% of frame height. It retained 819 of those ticks at 540p and 1,411 at 1080p. Slow motion, axial shots, contact exclusions and the core silhouette are preserved. Seven Vitest tests and frontend build passed.

At the Vite root run `(await import('/tests/vfx/broadside.ts')).broadside()` for the 640×360 broadside scale check. Measured table width 31.31% of frame. At 6 m/s, 17 edge pixels changed across eight subpixel positions with no loss of bright core samples. Reduced motion changed none. The isolated matte geometry is a scale fixture only.

Combined release experiment used architecture cd4afab, engine cb1ad35, ball 77eb7a8, paddle e0a4351, biomechanics 08eaa65, animation c2619b3, controls ea9db28, AI 8eb5591, match de30e69, rendering 00dead0, lighting 365626b, arena 8eeb580, characters 5da6e9e, materials 13c407e and broadcast 8884517. Used local source exports only. No other department files are included in the PR.

The standard 12 s architecture entry timeout failed on software WebGL2 with this larger build. Real-time Space input did not visibly start play under that load. Repeating the actual Space key through the Vite build with Playwright's clock advancing 65 ms per frame produced a visible serve, crossing and return. Shader draw counts reached 1 at tick 187, 2 at tick 343 and 5 at tick 405. The clock-controlled functional check does not establish real-time GPU performance. Next profile idle and cold-start work for reduction.

## Cycle 11 · Startup and idle cost

Profiled module construction against two 5da6e9e athlete rigs, each with 13,300 skin triangles. Repeating three transforms per triangle cost 4.14 ms median for VFX construction. A shared vertex mask now excludes triangles outside the brow before full transforms. Idle emission pools skip work after the last particle expires. In the same local Node profile (100 creates, first 11 discarded) median setup fell to 1.91 ms. Median batch-average ready update cost over 21 batches of 10,000 went from 380 to 262 ns. These measurements are workload-specific and too small to account for the combined software-renderer timeout. Six Chromium athlete captures matched the pre-change files byte-for-byte. The broadside check retained 17 changed edge pixels and zero lost cores. Seven tests and build passed. Next examine particle visibility at floor contact and in reaction replays.

## Cycle 12 · Credible shoe scuffs

An explicit floor cue with only vertical velocity emitted seven grains. A true slide placed all seven at one site, producing an isolated bright speck. Scuffs now require 1.3 m/s tangential speed. A stratified 42×16 mm contact patch, smaller radii and gravity with linear drag limit the visible plume. At 3 m/s and seed 42 the laboratory camera showed seven separate faint sites on release, two after 20 ticks and none by tick 27. A vertical plant produced zero particles. Eight tests and build passed. This channel still requires an explicit dusty-surface cue. Next check compatibility with the integrated app after the first review.

## Cycle 13 · Responsive character geometry

The updated character module keeps its skeleton but replaces the skin geometry when crossing its responsive thresholds. Prior samples remained on the old surface after a resize. A 2 mm shift in the test geometry reproduced a 2 mm placement error. The binding now detects a geometry swap, releases its own previous resources and samples the active triangles while retaining exertion. The replacement test passed within 0.5 micrometres, with one surviving bead mesh. Inspected both front and rotated compact views with the updated character model. Eight tests and build passed.

Before this fix, VFX 80ab180 passed an additional local 640×360 broadside release trial with architecture 48e0af8, engine 879b147, ball f211bfe, paddle ee23263, biomechanics eafbaf2, animation 04511f6, controls 29147e0, AI 89c5e1c, match c8f9f24, render ad3113a, lights 75f517d, arena 8ff796e, characters 16f066b, materials d5c2941 and broadcast fa3865e. The Space-key trial used controlled 65 ms frames. The shader drew eight times through tick 577. The white core remained visible across the net and through the far-side return. Next rerun this same local integration on the candidate commit.

# Camera-relative exposure · second review

## Cycle 1 · Tracking pan

Tested on integrated main cf14115 after PR #6 merged. The former world-space shutter widened a 60 px ball to 64 px even when a tracking pan or dolly held it centred. Reprojecting the previous view over a short velocity extrapolation preserves 60 px and removes the extra draw in both views. A fixed camera still gives 64 px during lateral motion, as does a hard cut into that angle. Repeated samples update correctly. Reviewed real WebGL2 tracking shots in Chromium.

`npm run release` passed. The unmodified `npm run test:entry` passed at 960×540 and 390×844, including pause and restart. This integrated revision uses calibration positions, so the rally tests use the VFX camera fixture. Full suite 155 passed, one skipped. Run `node tests/vfx/browser.mjs` after building WASM for both motion preferences and all fixture views. Next test camera projection changes during a cut, particularly clipping planes.

## Cycle 2 · Clipping invariance

A near-plane change from 0.01 to 0.12 m during a lateral test turned the previous projection's dimensionless depth into a spurious velocity. The silhouette shrank from 64 to 63 px. Reconstruct X and Y with the lens's perspective scale and offset while retaining physical Z. The test now measures 7.5 mm transverse shutter travel at 6 m/s, zero axial travel and 64 px width. The clipped and unchanged camera renders matched byte-for-byte in Chromium. Ten VFX tests and TypeScript passed. Next test abrupt changes of sensor framing during desktop/mobile resize.

## Cycle 3 · Responsive framing

A change in aspect from 0.5 to 1.5 widened an off-axis stationary ball to 65 px. Discarding the obsolete sensor framing on resize brought the ball back to the 61 px stationary reference and removed a redundant draw. Inspected both renders in Chromium and tested mobile, desktop and reduced motion. All eleven tests and TypeScript passed. Next distinguish a lens cut from a smooth change of focal length.

## Cycle 4 · Lens cuts

Changing vertical FoV from 42° to 25° while holding the camera position and subject still gave the stationary ball a two-pixel fringe. Large focal or principal point jumps now invalidate only camera motion. A continuous 24°/s zoom remains part of the velocity calculation. Inspected the new 61 px result in Chromium against the earlier 63 px render, with one fewer draw. Twelve VFX tests, TypeScript and browser tests passed. Next address the 64 px silhouette seen with exact tracking at 16 fps, where a 60 px silhouette should persist.

## Cycle 5 · Lower frame rates

At 16 fps a tracking camera moved 0.375 m in a single frame. The old 50 ms cutoff caused a false 64 px exposure. A 100 ms history bound, 12 m/s maximum dolly and 0.65 m displacement ceiling retain the 60 px centred silhouette at 16 fps. Verified 2–24 tick intervals, dismissal after 25 ticks, and rejection of a 20 cm cut in 2 ticks. Chromium showed one draw while tracking and two for lateral play. The wide test kept the 31.31% table width and the white core across 8 subpixel positions, with 17 changed samples in standard motion and zero in reduced motion.

Release and stock entry tests passed on cf14115 with this change. Inspected the calibration court in Chromium WebGL2 at 960×540 and 390×844. The full suite passed 159 with one skipped. All 13 VFX tests passed. On the separate 16-department build described above, rebuilt with this VFX revision and inspected the 640×360 match through ticks 187, 343 and 577. Space triggered a serve. Nine exposure draws were recorded and the ball remained visible on the return. The supplied mobile viewport uses software WebGL, so physical-device frame time remains unverified. Next inspect close-up sweat response during consecutive returns with the integrated character rig.

# Athlete inserts · third review

## Cycle 1 · Reflection and skin colour

Tested with character ea60df3 and broadcast c7b7544 in a local combined checkout. The old diffuse beads darkened 56 frontal and 35 oblique green-channel samples by more than three code values at 640×400. The water now contributes only its dielectric reflection. Both views had zero darkened samples and 46 and 35 brightened samples respectively after twelve strikes. Inspected both images. Reduced motion had no changed pixels or extra draws. All 13 VFX tests and TypeScript passed. The optional browser probe uses the actual skinned athlete when installed. The 720p reaction framing still showed no sweat and at 1080p no samples exceeded the three-level threshold. Next inspect a low-frequency reflection from damp skin at those distances.

## Cycle 2 · Reaction distance

A film sampled from the actual head-weighted triangles now reflects a broad highlight under the smaller beads. Inspected front, angled and reaction-camera views. The peak wet-minus-dry green-channel difference rose from 0 to 4 at 720p and from 2 to 5 at 1080p. In the close view, 5,896 of 256,000 samples exceeded three code levels, with a peak difference of 19. No darkened samples. Thirteen tests, TypeScript and the rig probe passed with both motion preferences. The film is invisible beyond the close-up distance. Next remove the two redundant draws observed from directly behind the athlete.

## Cycle 3 · Rear camera cost

A rear camera drew both sweat layers even though the head hid all fragments. Head-space orientation now rejects a conservative cone behind the athlete before either draw. Real Chromium captures matched byte-for-byte for the frontal, oblique, 720p reaction, 1080p reaction and rear views. Rear draws fell from two to zero. Inspected the rear and angled frames. Tested a turning head plus standard and reduced motion. Thirteen tests and TypeScript passed. Next measure how abruptly beads appear at the first exertion threshold.

## Cycle 4 · Exertion onset

In the prior rig test, the second strike instantly lit twelve samples at tick 480, with a twelve-level peak. Split accumulated effort from surface wetness with an analytic 0.8 s rise and a smooth fade at the threshold. On the exact same tick and ten ticks later Chromium now shows zero changed pixels. Twelve returns still give a peak of 19. Inspected both the contact and the sustained exertion frames. Thirteen tests, TypeScript and both browser motion preferences passed. Next measure and reduce duplicate moisture geometry on both rig detail levels.

## Cycle 5 · Geometry and integration

The triangular film repeated 1,254 vertices for 418 triangles. A shared index now references 256 vertices, reducing attribute and index storage from 50,160 to 12,748 bytes per match rig. For compact detail the change was 774 to 160 vertices and 30,960 to 7,948 bytes per actor, preserving all 258 triangles. Both athletes measured identically. Checked five exertion frames against the previous build byte-for-byte and inspected front and angled shots. The post-change optical probe passed for both motion preferences.

On the integrating app with cf14115, release and entry tests passed at both viewport sizes with pause and restart. The full suite passed 159 tests with one skipped. The standalone VFX browser suite passed, with its character probe separately exercised against ea60df3. Next check startup cost on a combined live game and confirm the camera's point cut.

## Cycle 6 · Mobile allocation and point cut

Both athlete detail levels still allocated two hidden meshes on a 390×844 viewport. Delay binding until frame preferences are known and release on entry into small-screen or reduced-motion mode. All four athlete/detail combinations now omit the film and beads on mobile. A return to desktop preserved five browser captures byte-for-byte. Checked the oblique and 1080p reaction views, the rig probe in both motion preferences, 13 VFX tests and TypeScript. Timing varied under concurrent software rendering, so these claims concern allocations and pixels.

A separate release integration of cycle 5 with architecture 1d85306, engine ae39d72, character 72cdf5e, broadcast c7b7544, rendering ee5a9f5 and other local department exports showed a Space-key serve, seven exposure draws and a point reaction at tick 577. The 640×360 shot cut back to the wide court by tick 764. The first point had insufficient exertion to activate the detail, as intended. Next check evidence from a full-resolution court insert with the current lighting and materials.

## Cycle 7 · Material and light integration

On exports of characters 72cdf5e, materials b5eae94 and lighting b48edcf, the high-tier physical material already carries a clearcoat moisture model. The fallback surface is now omitted for clearcoated skin. The 720p insert went from one additional draw to zero, and 1080p from two to one. Inspected the angled and high-resolution views. A direct overhead front view retained ten brightened samples at a peak of eight code levels. Verified ordinary skin still has both layers, and reduced motion has neither. Thirteen tests, TypeScript and the combined rig probe passed. Next measure how changes in head angle affect the very faint perspiration highlights under the venue's overhead key.

## Cycle 8 · Moving under the overhead banks

On coated skin with the high lighting preset, turning from −30° to +30° in ten-degree steps initially showed 4–12 brightened samples and a peak of 6–9 levels. Increased only the discrete reflection weight when there is no separate film. The seven angles now show 15–28 brightened samples, peaks of 11–18, with no darkening or extra draws compared to cycle 7. Inspected both ends of the turn. The combined 640×400 fixture measures 23 frontal and 15 oblique brightened samples, one draw each. Rear and reduced-motion views have no changed samples and no extra draws. Thirteen tests and TypeScript passed. The browser suite now also probes the high-quality material and tournament lights if all three peers are present. Next verify the close-ups and point cut on the full build after integration.

## Cycle 9 · Skin detail changes

A compact/full alternation on character 72cdf5e moved the indexed beads an average of 26.73 mm, with one shift of 79.86 mm. Mesh topology was driving the random sequence. Seed the positions in head space, then project onto the actual forward-facing triangles of each rig. All twelve sites matched to within 0.064 mm across two compact switches and returned exactly on full detail. Inspected both renders. The new test deliberately reorders faces and verifies lateral coordinates and surface depth. All 13 VFX tests, TypeScript and both preferences of the high-tier portrait probe passed. Next run the new sites through the integrated release and bracket rapid resizing during match play.

## Cycle 10 · Single-bead onset

Although the first sweat appeared gradually, each later drop arrived at its full radius. Checked adjacent ticks at 701, 819, 935, 1051 and 1335. The largest one-tick change was 15 levels. Only the newest instance now grows in place. Each tested transition peaked at one level, no samples crossed the three-level threshold and a repeated frame exactly reproduced the radius. Inspected the 6→7 bead frame. Thirteen tests, TypeScript and the court-lighting portrait probe passed in both motion modes. In a separate cycle 9 match trial the app maintained the rally through widths 960, 730, 814, 390 and 960 before the point cut at 1280. Next repeat release and browser validation on the new integrating main.

# Ball readability and impacts · fourth review

## Cycle 1 · Slow-motion onset

With the live match-ball mesh, the overhead lighting module, tournament court and broadcast rig, a 2.399→2.401 m/s step in the contact view changed 43 samples at a peak of 36 red-channel levels. Smoothly fade the shutter over 1.5 mm of travel and 0.45 projected pixels. The step now changes zero samples. At 2.6 m/s the peak is three and at 9.6 m/s it stays at 52. Inspected the 640×360 contact view and checked sideline, wide, approach, contact and follow angles. Fourteen tests and TypeScript passed. Next remove exposure crossing through the tabletop immediately before and after a bounce.

## Cycle 2 · Bounce approach and departure

With a 0.5 mm gap and an 8 m/s vertical component, a symmetric shutter extrapolated through the tabletop. Bound the interval at the physical surface only for crossings within the table extents. An approaching ball now affects 22 lower-half samples instead of 68. An ascending ball affects 20 instead of 68. Both retain the upper fringe and no core samples darken. Checked incoming and outgoing shots in Chromium. Horizontal travel stayed at 140 changed samples. Fifteen tests and TypeScript passed. Next inspect nearly axial approaches and camera motion when the projection shrinks.

## Cycle 3 · Axial motion

In the tight contact camera, a 2 m/s lateral component crossed no brightness threshold by itself, yet adding an 8 m/s approach along the lens axis brightened 38 samples by up to 36 levels. Now base the onset on apparent transverse travel including perspective parallax. Reviewed the same court and camera in Chromium. Axial components of 0, +4, +8, −8 and +16 m/s all leave the centred 2 m/s lateral test unchanged. Moving the subject off axis still activates real parallax. Sixteen tests and TypeScript passed. Next check visibility through the physical net at the edge of contact.

## Cycle 4 · Mesh and tape

A net approach at 12 m/s with 0.5 mm clearance changed 57 samples on the net side of the ball. Restrict the shutter to the current side using the court dimensions and a rounded exclusion region at the top cord. Inspected approach and departure in the real court's contact camera. Both now change 6 samples on the net side and preserve all 71 on the opposite side, with no darkened core samples. Seventeen tests and TypeScript passed, including a 12–16–20 mm grazing geometry check and clear passes above and beyond the net. Next measure exposure consistency in the sideline shot at different drawing-buffer sizes.

## Cycle 5 · Subpixel stability

At 640×360 and 6 m/s in the sideline camera, moving the ball in 0.9 mm increments made the total absolute change in red values swing from 4 to 99 over sixteen positions. Filter narrow exposures with four rotated subpixel taps, sharing a single lighting evaluation. The range is now 21–39. Reviewed the wide and close camera renders. No bright samples were lost on sideline, wide, approach, contact or follow cuts. The added court sweep uses the production mesh, renderer, arena, lighting, materials and camera. Run `node tests/vfx/browser.mjs --court` after the WASM build. The sweep, both motion preferences, seventeen tests and TypeScript passed. Next check the visible edge of a rim bounce outside the tabletop rectangle.

## Cycle 6 · Edge bounce

The native solver projects onto a finite rectangle, so a shot 12 mm beyond a sideline can still bounce. The flat shutter cutoff missed that case. Intersect the short optical interval with cylindrical edges and spherical corners, excluding the underside. At a vertical speed of ±8 m/s, the inspected contact view at the white sideline now changes 21/17 lower samples on approach/departure, down from 66/64. The bright count stayed at 576/577. Eighteen tests and TypeScript passed, including mirrored side, end, corner and underside cases. Next compare HDR presentation with the direct camera across a cut.

## Cycle 7 · HDR cuts

The same contact shot peaked at 51 red levels on the canvas and 98 through HDR. Compensate for blending ahead of the display curve when a floating-point target is bound. A first trial reduced the wide peak to one level, so weight compensation by projected pixel footprint. In the new browser regression a direct → HDR → direct cycle measured 51 → 59 → 51 and a zero change in the central nine-pixel radius. With high lighting and HDR, inspected wide, contact and follow shots. Their peaks were 4, 46 and 31, compared with 4, 83 and 67 previously. Eighteen tests, TypeScript and the browser suite passed. A separate cycle 6 scratch build using native engine a7753ba and opponent 32eb579 reached a point at tick 577 after a Space serve. That run is separate from main’s calibration fixture. Next check post-side grazes and clear around-the-net passes.

## Cycle 8 · Net extremities

A drive at x = 0.927 m and 12 m/s beside a post brightened 70 samples on the post side. Use one finite-rectangle interval calculation for both the table and net. It now handles lateral and lower net edges, including corner contacts and the table underside exclusion. Inspected the approach and a clear pass. The post-side count fell to 7 while the opposite 72 remained. A clear drive at x = 0.936 m retained 70 and 72 respectively. Nineteen tests and TypeScript passed. Next check readability throughout the keyboard-served rally, including changes in render resolution.

## Cycle 9 · Economy rendering

In the keyboard-served WASM trial the live buffer fell from 640×360 to 512×288. Freezing the same 5.35 m/s sideline shot at the smaller size measured a shutter weight of 0.031 and zero changed samples. Use display height for the motion threshold during upscaling, limited to 1.6 times the buffer height. The 65–100% sweep now holds weight 0.694 and changes 1–5 samples. The economy tier changes four with a six-level peak. Inspected 65%, 85% and full renders. Twenty VFX tests and TypeScript passed including an extreme downscale cutoff. The cycle 8 release passed 401 tests with two skips, desktop/mobile entry and WebGL restoration at tick 288 followed by tick 400. Next check the same live rally from the portrait angle and repeat exact-head validation.

# Broadcast detail and frame cost · fifth review

## Cycle 1 · Dry athlete setup

The first desktop frame eagerly scanned both match rigs and created four hidden skin meshes with 996 source triangles. Across 16 fresh VFX mounts this step measured a 5.2 ms median in Chromium. Gate binding on the exertion envelope and free inactive geometry at reset. Zero hidden meshes now exist before exertion and after reset. The first-update median fell below timer precision. Five browser captures covering dry, active, angled, rear and reset frames matched byte for byte. The active athlete still uses two draws without clearcoat. Twenty tests and TypeScript passed. Next check the first qualifying stroke while the subject is still distant.

## Cycle 2 · First qualifying rally

Cycle 1 still bound a skin in the distant master shot once the player had made two hard strokes. At 12 m, a 16-run test with three strikes measured a median 5.3 ms on first update. Project the actual head joint before scanning geometry. A 280 px/m preparation threshold leads the 360 px/m film onset. The median fell to 0.1 ms, dormant meshes went from two to zero and all five Chromium frames including the cut to oblique close-up matched byte for byte. Twenty tests and TypeScript passed. Next examine the cost of preparing an inactive athlete outside the frame during a close cut.

## Cycle 3 · Off-screen close-ups

A close-up with two exerted players prepared four meshes even when only one face entered the shot. Test a conservative head sphere against the actual camera frustum before binding. Repeated on the new match rig from f46b81c. The median off-camera preparation over 16 runs fell from 7.1 ms to 0.1 ms. The close shot processed two meshes and 498 source triangles, down from four and 996. Draw calls remained 14 and the five front, oblique, rear and reset captures matched byte for byte. Twenty tests and TypeScript passed. Next check retained resources after a long quiet interval.

## Cycle 4 · Cooling

After a 210-second simulation interval the film and droplets looked dry, yet both hidden meshes stayed attached. Calculate an upper bound on the last visible moment from the decaying effort envelope. Release the geometry once that bound passes while preserving effort for later strokes. Chromium now reports zero idle meshes instead of two and zero retained source triangles instead of 498. The five matching captures were byte-identical. Twenty VFX tests and TypeScript passed, including reactivation by a single strike after partial recovery. Next check GPU instance uploads during a held close-up.

## Cycle 5 · Held close-ups

Re-presenting tick 3000 twelve times incremented the matrix version twelve times and issued twelve WebGL bufferSubData calls on the 768-byte bead buffer. Preserve the last growing site's index and radius, restoring a full-size site only if it actually changed. A second twelve-frame run recorded zero version changes and zero matching uploads. The front and oblique renders showed the same reflections. Five inspected captures matched byte for byte. Twenty tests and TypeScript passed, including repeated sampling during partial growth. Next verify this against the fully integrated character, renderer and match build.

## Cycle 6 · Real reaction camera

In the native game the first point cut to the winner at tick 608 and resumed the court by tick 920. Reproduced the camera with a fully exerted athlete under high-quality lighting. At 720p on clearcoated skin, the bead pass issued one draw without changing a pixel. Wait until a typical 1.4 mm droplet reaches one pixel and broaden the smallest highlights. The 540p and 720p views now need zero extra draws. The inspected 1080p view changed three green samples by more than one level, peak ten and no dimming. No radii were enlarged. Twenty tests and TypeScript passed. Next measure the remaining hidden setup cost for coated skin at 540p.

## Cycle 7 · Coated skin preparation

Even with zero extra draws, both smaller reaction shots still allocated a bead mesh. Move coat detection ahead of binding, including in-place finish changes. A 12-run probe under high-quality lighting now reports no attachment at 540p or 720p. The previous first-update medians of 4.2 and 0.9 ms fell below timer resolution. All four captures matched byte for byte. Twenty tests and TypeScript passed. Repeated resets still rescan the high-resolution rig at 900p and 1080p, with measured medians of 3.6 and 3.8 ms in this run. Next determine whether stable head-local coordinates can be reused safely.

## Cycle 8 · Re-entering a close-up

A reset discarded the CPU projection even if the same geometry and pose returned. Weakly cache the twelve immutable sample matrices and vertex classification for each athlete, validating bind matrix, attribute identity and revision before reuse. GPU meshes still release. In a 24-preparation run, the first 900p shot read 40,581 indices. The following eleven and all twelve 1080p shots read zero indices. Repeated 1080p medians measured 0.2 ms. The 900p medians varied between 0.5 and 3.8 ms, so the tests check actual reads. All four captures matched. Twenty tests and TypeScript passed, including a zero-read rebind and a forced rescan after a 2 mm geometry edit. Next run the complete match, recovery and court suite on the combined work.

## Cycle 9 · Updated neck weights

The 956c56e character revision changed the face weights. The integrated front probe rendered zero layers. Of the fully head-bound vertices, 2,141 on the match mesh and 1,327 on compact now use the second slot. Sum all influences for the head before requiring 99.9% attachment. Both inspected close-ups recovered two layers and zero at reset. In the coated court probe 16 front and six oblique green samples increased by more than three levels, no samples dimmed and the rear view issued zero extra draws. TypeScript and 26 VFX tests passed, including match → compact → match with twelve attached sites throughout. The updated native review held 282 core pixels and added no contact fringe. Next run the complete release on the synchronized commit.

# Replay continuity · sixth review

Review measurements exercise the explicit VFX API. The main loop at a079f7d does not yet select a replay. Live play was checked separately on the preceding portrait work, with release passing 644 tests, seven skips, both entry sizes, recovery at tick 256 and resumption at tick 368. No review controls or UI are introduced here.

## Cycle 1 · Holding a point

A 3000 → 2800 → 2500 → 3000 tick review reset the live point. Crowd weight fell from 0.65 to zero and both athlete overlays vanished. Track the source and held live clocks separately. In Chromium the returned frame matched the original byte for byte, both layers returned and the weight recovered to 0.65. An ordinary live rewind still cleared it. Twenty-one tests and TypeScript passed. Next check early source frames for cues from later strikes.

## Cycle 2 · Earlier strokes

The first review step preserved live detail but showed eleven beads even after a single stroke at tick 360. Store the last 32 analytic effort envelopes per athlete. The first stroke now matches the dry image exactly, tick 1420 shows five beads and returning to tick 3000 restores all twelve. Inspected both earlier views. Twenty-one tests and TypeScript passed, including repeated growth after scrubbing. Next check individual replay contact ticks.

## Cycle 3 · Contact memory

With paddle, table, net and floor events recorded, only the final floor contact suppressed shutter exposure during review. The three preceding contact frames each changed eleven red samples in the controlled approach view. Remember 64 distinct impact ticks, including events between presented frames. After the change all four contact frames matched the sharp image and both adjacent paddle frames still changed eleven samples. Inspected the approach view. Twenty-two tests and TypeScript passed. Next exercise sub-tick playback rates and the actual broadcast review selector.

## Cycle 4 · Broadcast edit speed

Replayed the seed-zero WASM rally through the broadcast selector, arena, court light, match ball, materials and renderer in Chromium at 640×360. Applying a constant rate of one changed 113 red samples with a peak of 43 at tick 317 during the close slow-motion angle. The optional selectReviewFrame adapter selects the pose once and derives the local shutter speed from the edit, clearing it when the director resumes live. All five slow contact views now matched the sharp pass. Tick 338 still changed ten samples at peak eleven on the follow angle. No lost core samples. Inspected both angles. Twenty-three tests and TypeScript passed. Next compare the sub-tick clock with interpolated ball position.

## Cycle 5 · Sub-tick detail

Through the native review adapter the ball moved 33.50 mm along Z between ticks 314 and 315. A controlled three-droplet fixture stayed stationary through eight subframes and jumped 5.894 mm along X at tick 315. Accept the optional source timestamp only within the selected native tick. The same eight substeps now cover 0.737 mm each with the same final transform. Inspected the 640×360 contact frame, where the millimetre-scale drops remain barely perceptible. This measures transforms on an opt-in test emission, not detection of sweat from native strikes. Twenty-four tests and TypeScript passed. Next check repeats, discontinuities and resume through a durable native review test.

## Cycle 6 · Frozen emissions

Holding the native contact frame for nine presentations increased instance matrix version every frame even though no particle moved. Reuse the sample until source time changes or a new emission arrives. Nine version increments became one. All eighteen before and after captures matched byte for byte. Inspected the held angle. Twenty-five tests and TypeScript passed, including a 120-frame hold, a second emission at the same tick, expiry and a backwards seek. Next turn the native point sequence into a repeatable browser check.

## Cycle 7 · Native regression

The earlier timing checks depended on a scratch runner. After a WASM build, run `node tests/vfx/browser.mjs --review` to open the real entry, check both motion preferences, then isolate a separate engine in the same browser. Record a point, select the final stroke and read the rendered 48×48 region under court lighting. The contact and two holds at tick 314 showed zero changed samples, the 338 follow showed ten at peak eleven, and the repeated hold matched exactly. TypeScript and 25 VFX tests passed. The inspected approach, contact and follow views exposed the next gap, absent athlete and paddle occluders in this fixture. Add the host rig and equipment.

## Cycle 8 · Real occluders

Adding both rigged athletes and match paddles exposed a false positive. A red threshold counted 1,216 samples as ball at contact, including red rubber. Project the 20 mm sphere radius per shot, count only light RGB samples within 75% of that radius and test all three channels for dimming. The contact now measures 282 core samples with no loss and no added fringe. Visually inspected contact against the rubber and departure three ticks later as well as the assembled approach and follow views. Twenty-five tests and TypeScript passed. Next verify the release, live entry and recovery against the integration branch.

### Host integration

Import `selectReviewFrame` from `src/vfx`. Use `const pose = selectReviewFrame(director, fx, live, playback, paused)` once before rendering each review frame. Pass this pose to scene layers including the camera and VFX, keeping scores on the held native snapshot. Omit playback on resume. Only live events populate the effects timeline. The adapter reads the existing broadcast playback contract and leaves control of replay and native advancement with the host.

# Equipment and shutter travel · seventh review

## Cycle 1 · Rubber faces

Between native contacts the shutter extrapolated into the paddle. A controlled 15 m/s oblique insert with the production court, host blade and match ball showed 260 summed red-channel changes above one level on the rubber side at the face. Transform the optical path into paddle coordinates and limit its interval at either elliptical face. The same capture now measures zero on that side and retains 893 on the open side. At 1 mm separation the departure residual dropped from 354 to 31. The 21 mm clear-flight comparison remained 930 and 1102. Inspected the 640×360 oblique contact. This is a display constraint only, with no new physics events. TypeScript and 26 VFX tests passed. Next inspect rounded edge grazes beyond the ellipse.

## Cycle 2 · Elliptical rim

At an offset of 84 mm the centre misses the rubber face while the finite ball can still meet its edge. The old exposure kept both complete halves and contributed 252 summed red levels on the obstructed side. Compute the closest point of the finite elliptical cylinder and advance the optical path toward its tangent plane, for at most eight steps. The same oblique view retained 927 on the open side and zero on the obstructed side. A 102 mm lateral miss was unchanged at 859 and 330. Inspected two rim views. TypeScript and 27 VFX tests passed. Next evaluate actual native strokes and measure how often this bound changes the exposure under current render settings.

## Cycle 3 · Closing motion

Sampled 160 WASM serves with varied aim, power and spin on 956c56e, logging 416 paddle events. In an oblique Chromium insert from seed 137 at tick 621 the ball closed a 4.74 mm gap at 4.14 m/s while the blade travelled toward it at 4.71 m/s. A stationary surface allowed the entire 0.625 ms front shutter. Bound that side by the observed closing speed as well as the displayed surface, discarding stale, implausible and reset samples. The measured front duration fell to 0.535 ms. Variation on the blade side fell from 147 to 140 with the other side unchanged at 398. Reviewed seed 24 tick 401 as well, 527 to 517 and no change in the distal peak. Three unobstructed comparisons were unchanged. TypeScript and 28 VFX tests passed. Next check whether render cadence or slow motion loses this estimate on threshold crossings.

## Cycle 4 · Speed ramps

When the director ramped from 0.15× to normal speed the culled slow frames did not update blade positions. Seed 137 tick 621 went back to the full half shutter with a summed blade-side change of 147 instead of 140. Record paddle centres before rejecting low exposure. Reviewed the contact insert and compared the seven full-resolution Chromium captures against constant-rate controls. All seven now matched byte for byte. TypeScript and 30 VFX tests passed. Next check the 16-tick host catch-up interval on this same native sequence.

## Cycle 5 · Batched native updates

The host may advance up to sixteen native steps per rendered frame. In a seven-case reproduction that sampled the last pose of each batch, two oblique inserts differed from per-tick rendering. Observe the pre-step snapshot in the ordinary module input hook without changing the command. Accept it only for adjacent live rally ticks. A repeated run matched all seven per-tick captures byte for byte. Inspected both versions of tick 621 in Chromium. Thirty-one VFX tests and TypeScript passed, including actual loop strides of 1, 2, 4, 8 and 16. The unit fixture now gives each side its own paddle instead of sharing the player reference. Next verify the complete native release and the keyboard entry through a winner cut.

# Exposure across presentation modes · eighth review

## Cycle 1 · Resolved inserts

In 640×360 Chromium captures with the production court, camera, match ball and venue lights the close view at a controlled 9.6 m/s down-table speed had 2377 summed red levels of edge change on direct output and only 1322 on high. For this measure compare enabled and disabled draws, summing absolute differences above one level in a 48 px square. Ease compression for resolved rims where the high presenter already filters contrast. The same 25 px insert reached 2168, peak 47 against direct 46, no centre change. At 4.2 m/s it rose from 472 to 785 versus direct 1146. Inspected both inserts and the unchanged approach. Thirty-one VFX tests and TypeScript passed. Next examine the four-pixel approach where the high presenter loses more than half the edge signal.

## Cycle 2 · Approach shot

In the approach shot the high path attenuated the averaged four-tap edge again. The 4.3 px ball had only 16 levels of edge variation at 9.6 m/s against 53 direct. Release the linear compression gradually as the footprint starts using filtered coverage. The same browser view now measured 43, peak 10 against 11. At 6 m/s the signed total was 36 against 34. Inspected the angled view, sideline and end-on. The latter remained inactive at 6 m/s. The sideline high sum rose from 60 to 62 against direct 37. Next bound excess on that nearly horizontal path.

## Cycle 3 · Broadside spread

At the reference 640×360 resolution the filtered high sideline activated twelve samples above one level against five direct. Reduce the gain smoothly below a four-pixel silhouette for broad projected travel. The sideline sum at 9.6 m/s fell from 62 to 40 against 37 direct, with eight affected pixels. At 6 and 16 m/s, high measured 24 and 33 against 23 and 37. The centre stayed unchanged for all three. In the end-on view peak change was three levels at 9.6 m/s and just one at 16 m/s. Inspected the same sideline and end-on captures. Next check adaptive resolution.

## Cycle 4 · Adaptive resolution

At a 512×288 drawing buffer inside a 640×360 layout, the high presenter restores local contrast. In Chromium at 9.6 m/s this raised the close peak to 73 against direct 50 and the approach to 19 against 12. Follow the renderer pixel ratio at draw time and smoothly taper only brighter linear samples. The new peaks were 57 and 14. The sideline retained a peak of seven on both paths and the contact core stayed unchanged. At 6 m/s the close sum declined from 1116 to 830 against direct 1133. Inspected all three high captures. Next make the cross-tier checks permanent and verify the other colour channels and return to direct rendering.

## Cycle 5 · Projected colour masks and repeatable captures

The existing close-only check passed the first sideline imbalance. Exercise direct, high and direct fallback with production materials, lights and three camera positions at two buffer scales. Project the true ball centre and test all RGB channels within 70% of its radius. Against the previous shader this gate failed at 60 versus 37 in the first shot. The revised shader passed all six and reproduced direct variation exactly after each fallback. The largest RGB core change was one level on the scaled sideline. Reviewed those browser frames and the approach and contact inserts. Set VFX_CAPTURE to an output filename prefix when running node tests/vfx/browser.mjs --court to save all twelve frames locally. TypeScript, 31 VFX tests, the motion preference checks and native point review passed. Next verify the release through the keyboard entry on the integrated branch.

# Flight speed and contact · ninth review

## How the exposure responds

When the requested shutter path exceeds 26 mm or 1.8% of picture height, keep the central part of the original triangular response. The retained fraction sets the slope. This lets a faster shot fill in the outer edge without widening the streak further. Use the weighted time within each visible interval for lighting and depth. Normalize before clipping against the court and blades so an obstruction never amplifies the remaining edge.

Keep the native contact pose sharp and continue sampling camera and blade motion through it. An adjacent pair of rally velocities gives the size of the change at a paddle, table or net. A change of one ball diameter per tick gives the full response. After contact, ease the trailing half of the shutter back in over two diameters of outgoing travel or four source ticks, whichever comes first. Without adjacent velocities only the contact stays sharp. Also suppress fractional poses that interpolate across the impact. These are presentation choices. No change to physics, the opaque ball or particle emission.

## Browser comparisons

Each row contains six unscaled 112×96 crops from 960×540 Chromium WebGL2 frames on SwiftShader with the production court, lighting, match ball and a fixed diagnostic camera. The first row of each pair uses base `8f98c20`. The second uses the revised shutter.

**Speed sweep.** Left to right, 5.2, 8.32, 9.6, 12, 17.33 and 24 m/s down the table. The [reference ledger](../reference/observations.json) records 5.2 and 17.33 as caption annotations. The sweep, shutter curve and recovery timing are test and design choices. The wide scale fixture separately measures a 31.31% table width within the ledger's 31–32% range.

![Original speed sweep](16-vfx/drive-before.png)
![Revised speed sweep](16-vfx/drive-after.png)

In a 96 px square centred on the projected ball, sum absolute red-channel differences over one code level between draws with and without exposure. The old totals plateaued at 5,687 from 9.6 m/s up. The new totals across all six speeds were 3,383, 5,608, 6,344, 7,066, 7,730 and 8,048. The inner 70% of the radius stayed unchanged in all six shots.

**Paddle contact.** WASM seed 14 with aim (1, 0), power 0, spin 1 and serve on the first tick. The sequence shows ticks 299–304. The second frame is the strike.

![Original paddle sequence](16-vfx/impact-before.png)
![Revised paddle sequence](16-vfx/impact-after.png)

The strike frame matched exactly. One tick later the trailing side fell from 2,259 to 820 summed red levels as the ball left the blade. The leading half remained open. At the normal 640×360 game entry, a separate controlled Space-key run matched ball packets and events at 14 sampled ticks. The two paddle strikes and sampled table contact matched pixel for pixel. The largest RGB difference across the samples was three code levels.

After building the release, run `npm test -- tests/vfx` and `node tests/vfx/browser.mjs --court --review --streak`. The latter exercises the entry, tracked contacts, reduced motion, occlusion, direct and high output at two buffer scales, a native replay and the two strips above. Use `VFX_CAPTURE=/tmp/vfx- node tests/vfx/browser.mjs --streak` to save the current build’s `drive.png` and `impact.png` with that prefix. These software renders do not establish physical-device GPU timing.
