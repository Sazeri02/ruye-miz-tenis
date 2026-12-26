# 13 · Materials

## Using the surfaces

Initialize `createModule(ctx, { quality: 'high', seed: 13 })` from `src/materials` once before building meshes. The module and `materialsFor(ctx.scene)` expose the same `get(surface, tint?)`. For independent previews use `createMaterialLibrary({ quality: 'medium' })`. Dispose the owner at scene teardown. Materials returned by `get` and their maps are shared within that owner. For per-mesh edits use `library.instantiate('skin', { vertexColors: true, uv: false })` on painted, UV-less geometry. This preserves custom shader hooks, which Three's raw clone omits. Dispose each editable instance yourself. All maps are still shared and managed by the library.

```ts
const library = createModule(ctx, { quality: 'high' })
const top = new Mesh(new BoxGeometry(TABLE.width, 0.025, TABLE.length), library.get('table'))
const backhand = library.get('rubber', 0x181719)
```

- `skin`, `hair`, `eye`, `rubber`, `wood`, `ball`, `table`, `floor`, `textile` and `sweat` use nonmetallic Three.js materials with scene lighting. Supply UVs. Hair and wood grain run along V. The eye assumes a complete SphereGeometry facing local +Z. Use separate meshes for sweat beads.
- The studio module's default mapped `get('ball')` follows the match spin through pre-step and frame hooks. Use the unchanged, unrotated local axes of the host sphere. If an independent mesh already rotates or needs a different print orientation, use `instantiate('ball')` instead. The sphere stays opaque. The high and medium ball maps reserve alpha for contour data, so avoid treating it as opacity.
- The shader takes the prior tick's angular velocity as constant until the next tick. The quaternion describes the print alone. Backward seeks and the ready phase reset orientation. The available snapshots do not specify an absolute ball orientation.
- Albedo maps use sRGB. Red height and green roughness share a linear data texture with mipmaps. Procedural fields, palette, patterns and shading choices are original to this module. No downloaded textures, private references, model files or attribution dependencies.
- Low keeps only the eye texture. Medium adds albedo and roughness. High uses bump mapping and selected physical effects including hair anisotropy and fabric sheen. These are art-directed approximations. No measured skin scattering or optical fluid simulation.
- Run `npm test -- tests/materials`, `npm run build`, then `npm run dev` and visit `/tests/materials/fixture.html?quality=high` for the three-tier lit WebGL fixture.

## Iteration 1 · baseline 103eb86

The shared baseline had no surface library. Added the ten recipes, scene registration, seeded lazy maps, a WebGL fixture and tests. Seven Vitest checks and the production build passed. Chromium with SwiftShader displayed the root toolchain check (Three r180, 240 Hz). The root did not yet load department modules. In the fixture all ten centre samples differed from the background at each tier, with ten draws and 1 / 17 / 17 uploaded textures. Base-level CPU texture bytes were 16,384 / 278,528 / 1,114,112. No shader errors. This is a functional check, not a hardware performance measurement.

The magnified iris showed stair steps and the droplet appeared milky. Next, refine optical detail in close shots and validate under moving lights.

## Iteration 2 · spherical eye

On 1483e6f the 128² eye map looked stair-stepped at 190 screen pixels. Changed the spherical lookup to equal angular sampling, with a 512 × 256 high map, a softer limbal transition, iris crypts, a collarette and peripheral vessels. The same close-up now shows a smooth circular outline, fine radial fibers and a distinct pupil. Added a test for two or more transition texels and iris variation. Eight tests, build, root smoke check and 30/30 WebGL centre samples passed. Current base texture totals are 32,768 / 393,216 / 1,572,864 bytes. Next, correct overly opaque sweat and inspect specular response at grazing angles.

## Iteration 3 · skin and droplets

On 188a634 the isolated sweat sphere centre was RGB (91,96,103) over (32,39,50), obscuring skin. Added view-dependent single-pass bead coverage driven by incident angle and the actual GGX light response. High skin now redistributes directional diffuse light with a normalized per-channel wrap. The local shader patch leaves other surfaces and global chunks unchanged. On the new `?view=skin` fixture under both front and side keys (`&key=side`), highlights follow the lamp while pores remain visible through the drops. The isolated centre fell to (40,47,57). Nine tests, build, root smoke check and 30/30 WebGL samples passed. Next, inspect the conspicuously regular wood bands on paddle-scale geometry.

## Iteration 4 · paddle and handle

On 6efb397 the wood resembled equally spaced bands and stock box UVs placed side grain across the handle. Added a physical-scale equipment fixture, a continuous lengthwise grip UV direction, separate dark veneers, shadow reception and a wandering grain field with elongated vessels. The `?view=gear` front and side captures show lengthwise fibers on both grip faces and distinguishable laminated layers. The test requires average transverse albedo differences above twice the longitudinal differences. Ten tests, build, root smoke check and 30/30 WebGL samples passed. The ball still lacks a visible orientation cue for spin in a replay. Address that next.

## Iteration 5 · rotating ball

On dc0b75d the near-uniform ball provided no obvious indication of rotation. A small original stroke-based 40+ size mark and subtle seam now follow the spherical UVs on medium/high. Low remains unmarked. The WebGL `?view=replay` and `?view=replay&spin=0.75` views show the mark moving from centre toward the right edge without a duplicate on the reverse. In `?view=play` the ball remains a bright silhouette. The test limits dark coverage to 0.1–0.5% of the equirectangular map. Twelve tests, build, root smoke check and 30/30 WebGL samples passed. Base texture totals are 32,768 / 622,592 / 2,490,368 bytes. Next, assess the cost of those larger maps and the textile's disappearing weave.

## Iteration 6 · folded jersey

On 9bfee0b the magnified textile read as a square checkerboard. Replaced crossed waves with offset yarn legs, shaded recesses and smoother loop crowns. A new `?view=fabric` fixture reveals aligned knit columns under front and grazing lights, with broad folds still legible. It uses one draw and two textures. The test checks for at least 15 byte levels of separation in average roughness between crowns and recesses. Thirteen tests, build, root smoke check and 30/30 WebGL samples passed. Next, profile texture generation and reduce memory traffic without losing close-up detail.

## Iteration 7 · map bandwidth

On a149141 the two unused channels of each linear map wasted 491,520 high-tier bytes. Switched these maps to RG8 and gated unnecessary field evaluations outside the iris, sclera vessels and ball print. A local bytewise comparison against a149141 matched every active map channel at all tiers. The high-tier browser capture matched byte-for-byte, including the sweat, iris and ball. The exact base totals are now 32,768 / 499,712 / 1,998,848 bytes. A local Node 24 run constructing all ten materials 11 times per tier showed high median 62.52 → 47.53 ms and medium 16.86 → 11.07 ms. Timing varies with the host. Thirteen tests, build, root and all 30 WebGL samples passed. Next, address the cold-start spike for consumers preparing a full scene.

## Iteration 8 · amortized loading

The first complete high-tier map bake could stall a loading frame. Call `library.prepare(['ball', 'table'], 3)` once per loading frame until it returns true, or omit both arguments to prepare all surfaces. The budget in milliseconds is soft. CPU map generation yields every four rows. A synchronous `get` can finish a partially prepared map. GPU upload and shader compilation remain renderer responsibilities. No extra render loop, timer or worker is started by the library.

In Chromium, `?quality=high&prepare` distributed 90.5 ms of observed work over 27 slices (median 3.1 ms, maximum 10.4 ms). The rendered capture matched the synchronous path byte-for-byte. Medium used 13 slices and low two in this run. Fifteen tests, build, root and 30/30 WebGL samples passed. Next, verify custom shader preservation for per-player material copies and ensure cache keys keep distinct colours separate.

## Iteration 9 · editable instances and integration

Three r180's raw material clone omitted custom shader hooks. Two distinct floating-point tints also collided in a display-space cache key. Added caller-owned `instantiate` with optional UV-free vertex colouring, disabled tangent-dependent hair anisotropy without UVs, and retained linear RGB precision in shared keys. Seventeen tests, build, root and 30/30 fixture samples passed.

A disposable overlay on architecture f2385f6 passed 22 tests, Emscripten 4.0.10 release and Chromium entry checks. The ball was visible at 960×540 and 390×844, ticks 164 and 400, with 97.6% and 98.5% of the sampled centre court lit. This used the static calibration engine. In a separate side-by-side check on characters 0645b05, the UV-free skin retained painted details. The jersey's white sheen washed out dark blue at the shoulder. Correct vertex-tinted sheen next. No peer files are included.

## Iteration 10 · garment colour fidelity

On 70547f7 a white sheen uniform desaturated dark kit colours on UV-free painted geometry. The new shader modulates sheen with the actual diffuse input after map and vertex colour, retaining a small neutral fiber component. In the same 23 × 17 shoulder region from characters 0645b05, mean RGB moved from (91,132,171) to (35,110,163). Front and side keys retained blue and contrasting trim. The two-colour `?view=fabric&paint=1&key=side` fixture shows the same effect on folded geometry with maps. Eighteen tests, build, root and 30/30 WebGL samples passed. Next, inspect actual scene consumers and tune the mobile tier choice.

## Iteration 11 · mobile selection and application check

On 14b7c38 the automatic tier used only the maximum texture size, selecting the most expensive path on high-resolution touch devices. The module now uses medium on coarse primary pointers and low for a reported texture limit of 2,048 or less. Explicit quality wins. It chooses at initialization so that rotation does not invalidate materials. Chromium touch emulation at 390 px selected medium. A 1080 px mouse viewport selected high. Both rendered ten swatches. Twenty-one tests, build and all 30 fixture samples passed.

In a disposable combined checkout of departments 01–15 plus architecture cd4afab, including core cb1ad35, arena c62c30d, rendering 3ddc47b and lighting 7d70487, 27 tests passed. The Emscripten 4.0.10 release and entry test passed at 960×540 and 390×844, ticks 192 and 464. The near athlete obscured the ball in the ready view. The arena used its own red floor. The host consumes the ball material only. No frame-rate or rally claim. Next, add optional darker court finishes and compare them under a broadside camera.

## Iteration 12 · competition finishes

The prior red default did not cover the two requested matte competition looks. Added `courtFinish(library, 'blue')` and `courtFinish(library, 'graphite')`. Both borrow shared maps for the playing surface, edge, lines and floor. Using `?view=court` or `?view=court&palette=graphite`, Chromium showed a blue top against charcoal and a charcoal top with orange trim against a muted teal floor. Both views had a visible white ball and used 17 draws including the geometry fixture. Twenty-two tests, build, root and 30/30 fixture samples passed. These are opt-in finishes. No arena defaults were overwritten. A repeated pattern on the floor and an overly dark hard-edged shadow need refinement next.

## Iteration 13 · wide-shot floor response

On 41ecaa7 the broadside fixture showed a repeated floor pattern. Replaced coarse colour changes with fine embossed relief and increased matte roughness. The fixture now uses a wider key shadow filter and reduced shadow strength. In the same 150 × 85 charcoal-floor sample at 1,100 CSS pixels wide, green-channel standard deviation fell from 1.36 to 0.37. The shadowed region's mean green rose from 20.6 to 41.2. The playing surface spans about 31% of the frame and its top boundary lies at about 54% frame height. Both front and side key renders retained a visible white ball. Twenty-three tests, build, root and 30/30 fixture samples passed. Next, check whether UV-free hair's broad highlights can follow the groom.

## Iteration 14 · painted hair

The UV-free fallback lacked directional highlights. Added `hairTangents(geometry, optionalGrowthAxis)` which returns a new tangent attribute without mutating the mesh. Install it with `geometry.setAttribute('tangent', hairTangents(geometry))` before requesting `library.instantiate('hair', { uv: false, vertexColors: true, hairTangents: true })`. Without that opt-in, untextured hair remains isotropic. This projects a growth axis onto the local surface and approximates the groom.

Twenty-four tests, build, root and 30/30 WebGL samples passed. Tests covered unit length, normal orthogonality and poles. Side-by-side skinned heads from characters 5da6e9e showed narrower side-light streaks with the new tangent frame. A stale development-server cache initially returned HTTP 504. The clean Vite session succeeded under both key positions. Next, automate browser assertions for the visual checks.

## Iteration 15 · browser regression checks

The previous close-up checks depended on a local harness. Added `node tests/materials/browser.mjs`. It uses the architecture integration toolchain's `playwright-core` and Chromium, with an optional `CHROME` executable path and `CAPTURE` path prefix for local inspection. The seed package lacks Playwright, so the script is separate from the default Vitest suite. Across eight renders it checked 30/30 visible swatches, texture counts, prewarm parity, a printed-pixel centroid moving from x = 548.5 to 685.9, palette contrast, shadow brightness and shader errors. Verified the rotated close-up visually.

Twenty-four material tests and the Emscripten release succeeded. The same temporary 01–15 + cd4afab integration as cycle 11 passed 30 tests, release and both entry checks at ticks 176/448. Vite warned that its combined chunk was 605 kB uncompressed. This did not include the entire studio. No change to the observed near-player occlusion. Next, verify lifecycle and repeated scene setup with real GPU resource counters.

## Iteration 16 · coarse clocks and teardown

A simulated 10 ms clock step with a 0.1 ms requested slice could make preparation return false forever. Preparation now advances at least one group of rows per call. The regression test completes the low-tier eye in at most 20 calls. In the browser, repeated high → medium → low mounts used 17/17/1 textures respectively. After each disposal, the renderer reported zero textures and zero programs. The final high-quality remount retained every swatch and matched the original ten centre samples. Twenty-five tests, Emscripten release and eight browser checks passed. Next, recheck the latest integrated match and diagnose visibility during a real serve.

## Athlete shading 1 · UV-free detail

The character finish adapter in f4901b0 uses UV-free painted skin and eyes, UV-free hair and UV-mapped textile. On 569b6e8 a face close-up had no microstructure. Added high-tier triplanar relief in bind space before skinning. It uses the existing RG8 texture. On a 125 × 38 forehead patch the mean absolute green difference between adjacent pixels changed from 0.24 to 0.93 under front light and from 0.67 to 1.42 under side light. The `?view=portrait` test geometry has no UV attribute and uses one draw and one texture.

Twenty-six material tests, release and eight WebGL checks passed. A disposable 01–15 overlay using architecture 48e0af8, characters f4901b0 and broadcast b449cb1 passed 34 tests, release and entry at 960×540 and 390×844. On the prior 569b6e8 overlay with the same peers, desktop broadside framing had already corrected near-player occlusion. A Space serve showed the ball during toss, return and travel beyond the table. Next, check the new detail's stability under animation.

## Athlete shading 2 · motion stability

A one-pixel lateral translation of a planar skin sample changed the green component of the same surface point by up to 17 levels under side light. Replaced screen-quad height differences with wrapped slopes stored in the high skin texture's BA channels. The same three texture fetches now return the slope field. This costs 32,768 additional high-tier bytes (2,031,616 total). Both key lights produced at most one level of change. Mean absolute differences were below 0.003 while adjacent-pixel texture contrast remained above 0.99. The ten browser checks now include both translation cases. Twenty-seven tests and the build passed. Checked actual f4901b0 portrait renders under both keys. Next, inspect skin shading at distance in the newly integrated app.

## Athlete shading 3 · rally-dependent skin

The previous skin response was static through long exchanges. The high tier now adjusts the existing clearcoat via a shared shader uniform, driven by paddle-event count and elapsed simulation ticks. Both players share the response. A backward seek clears it. This is an art-directed visual effect and does not affect gameplay or simulate stamina. For independent previews use `library.setMoisture(0.6)` or `?view=portrait&moisture=0.6`. In the studio host the next frame restores the event-driven value.

On cf14115, 159 tests passed and one was skipped. Build, ten material browser checks and entry at ticks 176/420 passed with pause and restart. That main revision lacks the athlete module. A separate portrait check with characters f4901b0 showed the cheek region's peak green increasing from 209 to 253 under a side key at full film. At that stress setting, 315 of 6,174 cheek pixels exceeded 220. The broad streak looked excessively glossy. Break it up and reduce the peak next.

## Athlete shading 4 · limiting hot spots

In the same side-lit face crop used for 965e9cd the maximum green fell from 253 to 222, and the count above 220 fell from 315 to 15. Updated clearcoat response to blend toward a water-like F0 of 0.02037, retain curvature roughness, and use the filtered skin normal for local reflection breakup. Dry highlights were unchanged. In the synthetic `?view=portrait` stress test, a wet sphere retained 985 pixels above 225 green compared with 890 dry and used a single texture in one draw. Twelve browser checks passed along with release and the entry test (ticks 172/389 including pause and restart). Vitest passed 159 with one skip. Next, check the integrated jersey at distance for texture crawl.

## Athlete shading 5 · team colours

The front-lit f4901b0 athlete's 190 × 164 chest patch averaged 128.0 blue on high and 139.7 on low. The knitted albedo and roughness modulation had no equivalent on low. Compensated paint after the texture and vertex colour multiplications, capped the reflected colour at unity and matched the mean roughness on plain cloth. The same patch now averages 141.5 and 140.0 respectively. With side lighting it averages 80.2 and 80.4. The painted two-tone folded-panel check passed with at most 3.05 levels of difference in the mean of any channel between tiers. All 15 WebGL checks passed.

On cf14115, Vitest passed 159 tests with one skipped. The release build and entry passed at ticks 168/378, including pause and restart. A separate 01–15 integration with architecture 48e0af8, characters f4901b0 and broadcast b449cb1 passed 38 tests, release and entry at ticks 176/448. The wide desktop and end-on portrait views retained distinct blue and red kits. Both builds emitted a combined chunk size warning. These are software WebGL2 results. Next, measure knit motion under magnification and minification.

## Match ball 1 · spin in live rendering

The jersey follow-up found less than 0.0013 mean change in green on the same chest patch after a one-pixel camera shift under either light. No aligned pixel changed by more than one. A more significant issue appeared in the host's match ball. It moved without rotating the ink. On b5eae94 two captures of the match mesh were byte-identical for zero rotation and a half radian.

Added inverse quaternion sampling to the studio's default mapped ball. Pre-step hooks read each spin snapshot without changing commands, positions or gameplay. The studio's own loop and mesh in the macro fixture now place the ink centre at x=458.59 and x=641.44 for opposite half-radian turns. A reset or backward seek returns to identity. The standalone library and independently instantiated balls retain artist-driven transforms.

The release and 17 WebGL checks passed on cf14115 + the athlete changes. Entry passed at ticks 176/408 with pause and restart. Vitest passed 161 with one skip. A disposable integration of 01–21 and 24 with architecture 0cf9e4e, engine 2e8ec55, characters ea60df3 and broadcast c7b7544 passed 45 tests and release. A Space serve showed the ball crossing to the receiver and returning in the broadside view. Spin detail is too small to judge in that wide shot. Next, address aliasing of high spin in magnified replays.

## Match ball 2 · high-spin aliasing

Three rotations over 50 ms (377 rad/s) had an identical endpoint image to zero spin. The new high-tier shader integrates stamp travel over a 1/1500 s exposure, limited to 0.64 rad and applied when the stamp is large enough. This is a virtual shutter choice for this material. The other surfaces and the host camera are untouched. On the actual match mesh the darkest maximum RGB component in the central crop increased from 28 to 135 for that speed. The ink remained visible as horizontal streaks. At 754 rad/s faint vertical repetitions remained. Next, suppress these and check for lost detail perpendicular to motion.

Vitest passed 161 with one skip. All 19 WebGL views passed, including the new static-versus-three-turn check. Release and desktop/portrait entry passed at ticks 160/380 with pause and restart. One draw and two textures for the match macro.

## Match ball 3 · repeated edges

At 754 rad/s, a 50 × 28 region of the printed numerals showed a visible sequence of vertical stripes. Measured mean absolute green deviation from the average at ±5 pixels horizontally. Adjusting the filter footprint to the 2:1 map aspect and direction of rotation lowered this from 1.055 to 0.435. The perpendicular peak-to-trough range increased from 46.8 to 49.6 levels. At half that speed the same horizontal deviation grew slightly from 2.04 to 2.21, where the ink itself has substantial structure. No extra shader taps.

Twenty browser views passed with the new high-speed ripple limit of 0.8. Vitest passed 161 tests with one skipped. The frontend build against the existing WASM and game entry passed at ticks 172/424, including pause and restart. Next, improve the magnified resting stamp's blurry contours.

## Match ball 4 · resting detail

In the host macro the resting numerals looked soft. In a 97 × 78 region there were 967 pixels with green in [65, 150). Stored distance to the original strokes in the opaque high ball albedo's spare alpha component, corrected the two arc endpoints and blended antialiased contours only under magnification at low motion. Transition count dropped to 243 and the counter in the zero remains open. The same two textures are used. The 754 rad/s ripple check still passed at 0.426.

Twenty browser views, 162 tests with one skipped, frontend build and game entry passed at ticks 176/384 including pause and restart. The medium tier still has a blurred stamp and rendered three turns identically to a stationary ball. Address the mobile path next.

## Match ball 5 · mobile consistency

The medium globe has less than one texel across a printed stroke. Its macro view had a broken arc and soft numerals, and a 377 rad/s turn rendered identically to a stationary mark. Packed a 64 × 64 magnified contour patch in the medium ball's existing alpha channel. Medium uses five motion taps where high uses nine, only near a fast magnified print. On the stationary mark medium now shows 1,453 dark pixels compared with 1,454 on high. At 377 rad/s the darkest maximum RGB component was 125 on medium and 127 on high. Both tiers use two textures and one draw. Low retains plain white plastic.

Release, 22 WebGL views and both game entry sizes passed at ticks 176/432 with pause and restart. Vitest passed 162 tests with one skip. A fresh local 01–21 + 24 integration with architecture 1d85306, engine 5026727, character c5fde23 and broadcast 0035ae8 passed 47 tests and release. Entry passed at ticks 160/432 with pause and restart. A separate coarse-pointer emulation at 390×844 passed at tick 176 and showed touch controls and both athletes. These are Chromium software-rendered measurements. The combined bundle still triggered Vite's size warning. Next, measure generation, upload and fragment work under the integrated startup path.

## Startup 1 · stroke evaluation

Profiled the initial default ball followed by the four character finishes used by the integrated game. The timing harness creates and disposes a fresh library 27 times in Chromium, discards the first and reports the lower median of warm CPU times. The high ball accounted for 9.2 of 14.4 ms. The medium ball used 4.3 of 5.0 ms. Precomputed each stroke direction and inverse squared length. The inner loop now compares squared distances and evaluates one square root after reduction. Ball preparation measured 7.2 ms high and 2.1 ms medium. Timing varies by host.

Compared all map bytes to dcaacd4 on every tier at seeds 13, 0 and −183. All matched, as did the captured high-tier macro image byte for byte. Vitest passed 162 with one skip. Build and entry passed at ticks 175/387 with pause and restart. Next, remove redundant work from ball texels outside the stamp.

## Startup 2 · dense and sparse passes

A first attempt to hoist latitude and reduce branches inside one texel loop measured 8.6 ms for high ball generation, slower than the preceding 7.2 ms. Instead split the regular grain and seam from the sparse ink and signed-distance patches. Base RGB and relief use bounded positive values and round during the byte store. High ball generation now measured 1.4 ms and medium 1.0 ms. The five match surfaces measured 6.4 ms and 1.8 ms respectively.

The same three-seed comparison matched every texture byte against dcaacd4. The resting stamp remained sharp and its WebGL capture matched byte for byte. Build, 162 tests with one skip, and game entry passed at ticks 180/380 with pause and restart. Next, reduce redundant work in the athlete relief path.

## Startup 3 · athlete surface CPU cost

Repeated lattice hashing and per-texel wrapped addressing were still performed on the main thread. Cache a wrapped 5 × 5 patch lattice and a 33 × 33 pore lattice during each relevant bake. The largest temporary grid is 9,248 bytes. Simplified positive byte rounding and the wrapped central difference pass. Median high-tier skin time moved from 2.4 to 1.4 ms and knit from 2.4 to 1.6 ms. The startup median varied to 7.2 ms due to a slower ball measurement. Full high preparation moved from 33.6 to 26.3 ms. No hardware GPU inference.

The three seeds matched dcaacd4 on every texture byte. Front and side portrait and painted fold views matched across the integer-rounding change. The macro still matched the original. Build, entry (164/396 with pause and restart) and Vitest (162 pass, one skip) passed. Next, address the 11.9 ms eye preparation in the full library.

## Startup 4 · eye preparation

The complete high library still spent 11.9 ms on the eye. This map is used for UV-mapped spheres. The current vertex-painted athletes use the UV-free eye path. Cached the longitude sine per column, latitude pair per row and wrapped vascular field. The high eye median measured 7.6 ms. All texture bytes still matched dcaacd4 across the three seeds and quality tiers. Both new `?view=eye` reference views matched their pre-change captures byte for byte. Vitest passed 162 with one skip. Build and entry passed at ticks 152/352 with pause and restart. Next, bound repeated restart preparation and provide a reproducible benchmark.

## Startup 5 · UV-free allocation and integration

Both current athletes instantiate UV-free painted skin. High previously allocated a 65,536-byte colour array for a map neither athlete sampled. The first projected request now creates only the 65,536-byte packed relief. A later UV request can add the colour map, including from a partial preparation job, without replacing the attached relief. Two tests verify single disposal and byte equality after upgrading. The full library budget remains unchanged. Re-run the CPU benchmark with `node tests/materials/profile.mjs`. On this machine, the post-sync high/medium medians for the match path were 5.7/1.6 ms over 26 warm samples. First measured calls were 21.4/3.7 ms. This excludes shader compilation and scene setup.

Synchronized the department branch with 0b0176b. Vitest passed 397 with two skips, Emscripten release succeeded with the existing combined-chunk warning and all 22 material browser checks passed. The integrated entry rendered two distinct skinned athletes and court lighting at 960×540 and 390×844, ticks 160/432. Pause and restart passed. The checkout at this point still uses the calibration engine. Next, inspect athlete reaction and equipment contact cameras with the current production lighting.

## Integrated finishes 1 · dry skin

Use `/tests/materials/studio.html?shot=reaction&side=1` or `?shot=contact` after release. The fixture reads the loaded WASM snapshot, mounts the studio renderer, court, lights, skinned athletes, cloth and equipment, and requests the production BroadcastRig cameras. It does not force a game event. Main 0b0176b uses the calibration engine, so the contact view frames the paddle at rest.

At 960×540 a long bright stripe ran along the dry right forearm. Lowered the dry outer layer, changed its IOR to 1.385 and broadened the base specular response. The projected roughness variation now also modulates chroma. In the 49 × 32 crop at (311,201), peak green fell 153 → 142, p95 fell 144 → 139 and mean fell 110.62 → 109.76. The red athlete's cheek mean changed by 0.99 levels. Rechecked both reactions and contact. Vitest passed 397 with two skips. Build, both entry sizes at ticks 160/432 with pause and restart, and all 22 material browser checks passed. The full-film arm reached 177 with a continuous streak. Address wet coverage next.

## Integrated finishes 2 · uneven wet sheen

An oblique, lower-frequency sample of the existing relief limits coverage of the projected skin film. The first variation alone left peak green at 177. Limiting the upper coverage factor to 0.82 reduced the peak to 168. Pixels above 160 fell from 37 to 20 in the same 49 × 32 forearm area and from 261 to 99 on the other arm's larger crop. The dry contact view stayed byte-identical. Compared wet and dry contact views and the red player's reaction. The uniform controls this extra lookup and the dry case skips it.

The first variant passed 397 tests with two skips and both entry views. The revised build and both entry sizes passed at ticks 160/432 including pause and restart. Added `node tests/materials/studio.mjs 'contact&moisture=1'` to check the actual studio scene in Chromium after a release build. It reported 67.7% lit pixels and no clipped whites. Next, check knit details in both players' reactions.

## Integrated finishes 3 · knitted team shirts

The visible loop detail in a macro view disappeared under the mip filter in reaction framing. Added lower-frequency, lengthwise yarn variation coupled to roughness. Tested the actual athletes under the studio light banks. In a 44 × 28 region of the red sleeve at (570,344), mean absolute red deviation from the two vertical neighbours' average grew from 1.18 to 2.53 levels while mean red moved from 181.49 to 182.12. On the blue reaction panel at (370,359), the same blue-channel measure changed 1.19 → 1.67 and mean blue moved less than one level. Both shirt colours remained within the six-level tier limit in the folded-panel tests.

The production build, 397 tests with two skips, entry ticks 176/448 with pause and restart, and 22 WebGL checks passed. Rechecked both athlete reactions and the contact framing. Next, compare the host paddle with the library rubber on the same geometry.

## Integrated finishes 4 · racket face

The old repeated rubber tile read as a uniform panel in the contact replay. One UV island now spans one blade with a smoother elliptical strike zone and restrained variations around the rim. Borrow both rubbers and the handle finish through `paddleFinish(library)`. In the 960×540 production contact fixture, the red-channel standard deviation over x463–502, y240–300 increased from 1.47 to 2.46 levels, with mean 143.2 → 150.0 (host solid red 154.3). The edge and hand remained separate. The fixture's `equipment` switch borrows the materials and restores the original meshes before teardown. The app's paddle factory still supplies its own surfaces.

399 tests passed, two skipped. Build and both entry sizes passed with pause and restart. The contact fixture measured 67.7% lit, no white clipping. Next check the arena inlay and coated paint against both host venues.

## Integrated finishes 5 · playing surface

Under the same follow camera, the earlier library finish dulled the blue table and lifted the graphite reflection. Raised the base roughness from 0.67 to 0.84, reduced relief and kept reflectance nearer neutral. The mean blue channel of x265–466, y310–320 was 177.05 → 179.29 in the blue venue (host 180.02) and 70.25 → 68.99 in graphite (host 67.91). The central stripe and edge stayed distinct. Use `tableCoating(library)` to borrow the maps and roughness before the first draw while retaining the arena's own colour and shader. App paint is unchanged. The `paint` fixture option checks this combination.

The two follow views reported 75.0% and 68.2% lit pixels with no clipped whites. 401 tests passed, two skipped. Emscripten release, all 22 material views and both entry sizes passed (ticks 160/432, pause 592, restart 135). In a separate local integration build with a7753ba engine and 32eb579 AI, the entry point progressed from serve to an awarded point and player reaction. The five browser captures spanned ticks 128–724. No peer code or images are included. Next inspect hair and corneal reflections at reaction distance.

## Reactions 1 · painted hair

A `reaction&detail` view re-renders a 960×540 subfrustum of a 3840×2160 production reaction camera. It exposed a flat reflection across the top of the UV-free athlete hair. Project a skinned local growth direction onto the smooth normal and attenuate anisotropy at the poles. Authored tangents and plain unpainted materials keep their existing paths. The second athlete's crown (x407–549, y13–65) fell from mean red 65.08 to 60.52. Peak red in the first athlete's fringe (x383–605, y118–203) fell from 66 to 60.

Type checking, 40 material tests and both detail views passed. The 800×450 browser entry advanced ticks 112 → 256 without shader errors. Local horizontal detail on the first fringe dropped from 2.12 to 1.76 levels, measured as the mean absolute red deviation from the two adjacent pixels' average. Next recover fine strand structure at close range.

## Reactions 2 · fine bundles

The first two-axis projection put a visible woven grid over the crown. Replaced it with a single radial flow in the bind pose, deformed by low-frequency angular variation. A footprint filter fades unresolved fibres. In the same blue fringe the horizontal detail measure recovered from 1.76 to 2.13, with mean red 22.70 → 22.71 and no extra maps. Re-rendered both subfrusta and the full reaction. The new strands were visible in close-up and unobtrusive at 960×540. Some ran across the swept locks on the red athlete. Next address that mismatch.

Type checking and 40 material tests passed. The 800×450 entry advanced 112 → 256 with no console errors.

## Reactions 3 · swept locks

The second haircut sweeps across the default radial direction. Measure bending along and across the projected fibres, suppress conflicting strands, and calculate the angular derivative explicitly across the rear seam. A first browser pass caught a GLSL name collision. After correcting it, type checking, 40 tests, the 800×450 browser entry at ticks 112 → 256 and three reaction views passed.

Using the first iteration's local red gradient as the normal to the locks, measured the mean absolute gradient of the added pattern along the locks. In x420–559, y85–169 of the red athlete's detail view it fell from 0.854 to 0.460 levels/pixel over 7,696 samples with base gradient magnitude above 1.2. The blue fringe's across-lock measure held at 1.18 → 1.16. The swept hair had fewer diagonal marks. Hair still appeared completely dry under full film. Next couple dampness to the existing contact response.

## Reactions 4 · activity response

The old hair finish stayed dry when skin accumulated a film through sustained exchanges. At high quality, share the existing moisture uniform with the UV-free painted groom. Square its response for a slow onset and reduce diffuse reflectance and roughness with dampness. Under full film, blue-player fringe mean red fell 22.71 → 20.36 and peak red rose 67 → 78. The dry detail frame stayed byte identical. The wet red locks dropped 32.60 → 26.62. The blue crown had 310 pixels more than 15 levels brighter, forming a broad patch. Next vary retention by lock and constrain that peak.

41 material tests passed including uniform and version checks for both surfaces. Type check and the 800×450 game entry passed at ticks 112 → 256. Inspected both wet detail views and a team reaction.

## Reactions 5 · varied dampness

The uniform response brightened a continuous crown patch. Vary water retention across groups of adjacent locks and fade to a reduced mean near the pole and in distant frames. At full film, pixels brightened by over 15 red levels fell from 310 to zero in the first athlete's 135×43 crown at (410,30). The wet fringe peak stayed above dry (76 vs 67). The second athlete's wet lock mean rose from 26.62 to 29.37, still below the dry 32.60. The dry detail capture was byte-identical. Checked 41 material tests, both damp close-ups, the red player's full reaction and entry ticks 112 → 256. Measurements for these five comparisons use the same camera and lighting on 0b0176b with the earlier finishes.

Synced with 8537f4f and rerendered the three detail views using the integrated native engine and new overhead illumination. Both athletes retained the lock highlights without white clipping. These views now run by default in `node tests/materials/studio.mjs`. Next verify the incoming animated facial details and replay cameras on a served ball.

## Reactions 6 · native winner cut

The still fixture used the non-tracking reaction angle and never earned a point. The `winner` query now sends a single service command through the app loop, waits for the engine to award a point and lets the broadcast module choose the actual winner. The initial cut caught the blink, so sample a quarter second later. A true subfrustum tracks the animated head for `winner&detail`. The fixture does not simulate scoring or render the HUD.

Synchronized with a079f7d including the animated lids, native gameplay, broadcast and lighting. At tick 511 in the three winner views, clipped whites were zero. The mean red of the crown at (420,42), 150×68, fell from 35.6 to 32.7 under forced full moisture. The adjacent fringe fell from 17.5 to 15.0, with distinct highlights. Release and entry at ticks 160/432 passed, including pause 592 and restart 131. The combined suite passed 639 with seven skips. Next study the corneal glint and sclera inside these animated lids under the integrated bank lights.

## Eyes 1 · lid occlusion

The integrated winner close-up exposed a flat, overly bright band below the upper lid. Use `winner&detail&eyes` to inspect a narrower camera subfrustum. With the a079f7d lighting, the upper sclera's mean green at (595,351), 25×4, was 160.3 against 151.3 in the central 25×6 at (595,361). A bind-normal occlusion gradient brought the upper band to 150.1 and held the central sample at 151.3. The unchanged glint mesh also darkened (peak green 236 → 209). Next separate its reflection from the iris pigment.

Checked the winner, both studio athletes and 800×450 entry at ticks 112 → 256. Type checking and 44 material tests passed. The stand-alone UV globe keeps its existing finish.

## Eyes 2 · iris tracking

Read the two iris landmarks once per bound skeleton from the existing character joints. Gaze no longer requires a static projected iris, and the authored glint stays separate from the colour treatment. No geometry or skeleton changes. At the same native reaction, peak glint green returned to 236. Green deviation in the iris at (632,351), 10×27, rose 3.27 → 4.92 while central pupil mean green stayed 0.2. The macro view revealed regular spoke spacing. Next check the pattern against different pixel footprints.

Inspected both athlete reactions and the narrower eye view. Type checking and 45 material tests passed, including a moving iris and switching to an unrigged object. Entry ticks 112 → 256 passed.

## Eyes 3 · pigment filtering

The first radial pattern made regular spokes and used only the radius to estimate the pixel footprint. Compute the angle derivative from both screen axes and filter three irregular bands independently. On a 64-point green-channel ring centered at (653,366), radii 21 and 16 pixels at tick 511, the fraction of non-DC spectral energy in bins 24–32 fell 15.8% → 3.5%. Adjacent sample differences fell from 4.53 to 3.28. Mean green held 27.44 → 27.56. This is a single-frame spatial diagnostic.

Inspected the winner's iris under both lighting setups and the second athlete. Type check, 45 tests and the 800×450 game at ticks 112 → 256 passed. Next check the reflection of the light bank on the curved eye.

## Eyes 4 · cornea

The earlier painted iris inherited the sclera's smooth normal with no distinct corneal cap. At high quality, estimate a shallow 0.68 mm cap from the iris coordinates and apply its screen-space gradient only to the tear-film reflection. The diffuse pigment and geometry remain in place. Pupil mean green in the central 13% by area of a 28×21 radius ellipse at (653,366) changed from 0.75 to 2.04 on the blue court, and from 1.37 to 1.23 on graphite. The difference is subtle and depends on the lamp direction. The separate glint stayed present.

Both venues, winner and second athlete, type checking, 45 tests and the 800×450 game entry at ticks 112 → 256 passed. Next account for the lower refractive index contrast below the film.

## Eyes 5 · reflection budget

The underlayer used a full air-to-cornea index even though the outer film already reflected light. Set its relative index to 1.376 / 1.333 and place the film intensity on the physical material. The combined normal-incidence reflectance estimate fell from about 4.5% to about 2.06%. The new unit check bounds this estimate below 2.1%. In the same pupil region, mean green changed from 2.04 to 1.07 with blue lighting. The artist's glint peak stayed 236. Graphite retained a distinct response (1.58 mean). The UV globe retains its previous index.

Checked the winner in both venues and the second athlete. Type checking, 46 tests and 800×450 entry at ticks 112 → 256 passed. The compact tiers still execute angular filtering intended for large close-ups. Next move their lid response to vertex shading.

## Eyes 6 · quality tiers

Mobile and low-quality instances still evaluated angular frequencies that disappear in the wide shot. Keep the high path and move the compact lid and pigment response to the vertex stage with no iris uniforms or extra maps. Compare tiers in the fixture with `winner&detail&eyes&materialTier=low`. In the iris sample, low and medium green averaged 29.7 against high 30.6. The central sclera sample measured 152.3 against 151.2, and glint peak green was 236 in all three. The high capture stayed byte-identical. The low reaction retained both gaze and eyelid definition.

Type checking and 48 material tests passed. The 800×450 game advanced 112 → 256 without browser errors. Added all three eye views to the automatic fixture checks. Next review broader skin colour variation on the same actor under both venues.

## Portrait 1 · local oil response

The winner's face had almost uniform highlight width despite different surface curvature across the cheeks, bridge and forehead. Use the skeleton's bind landmark to interpolate a soft T-zone roughness adjustment on the vertices. No texture, rigid head placement or mesh edit is needed. The high projected skin path stays neutral without the matching rig.

At native tick 511 on the integrated a079f7d presentation, peak green on the bridge at (591,340), 54×45, rose 132 → 135. Mean forehead green fell 97.1 → 96.7. The cheek, ear and lip samples stayed unchanged. The other actor's bridge changed less than one mean level. Inspected dry, wet, second-player and full reaction views. Type check, 49 material tests and entry at 96 → 240 passed. Next test a restrained change of cheek tint with activity.

## Portrait 2 · cheek colour

The wet winner showed a specular change but nearly constant diffuse cheek colour. Blend a localized warmer response with the existing shared activity signal and the original vertex paint. The forced activity sweeps of 0, 0.5 and 1 gave red minus green means of 73.74, 78.10 and 81.65 at (476,351), 56×23. The prior full-activity result was 73.51. The dry winner stayed byte-identical. This is an artistic response shared across players and does not model fatigue.

Tested the three levels and the second actor's damp pose. Type check, 49 material tests and 800×450 entry at ticks 112 → 256 passed. Next compare the thin ear rim against adjacent opaque skin.

## Portrait 3 · ear transmission

The ear rim had the same reflection as opaque skin on the jaw. Use a soft mask around the outer ear, redirecting part of the normalized diffuse lobe to the far side with higher transmission in red. This depends on the existing direct lighting. No emissive term or extra light is used. In the 36×80 winner ear crop at (327,286), the red channel gained up to 13 levels at back-facing edges and lost up to 10 on front-lit skin. Mean red changed by −2.62. The other athlete showed the same limits with mean −2.73.

Compared the winner on both courts and the second player. Type checking, 49 tests and the 800×450 entry passed at ticks 112 → 256. Next address the smooth lip surface in reaction framing.

## Portrait 4 · lip surface

The lip inherited uniform cheek pores. A soft local mask now reduces the pore strength, modifies roughness and resolves fine furrows with a footprint filter in close-up shots. Across the winner's lip at (573,455), 44×9, mean absolute red deviation from horizontal neighbours' average rose 0.602 → 1.690 and mean red moved from 123.78 to 122.93. The second athlete at (367,403), 21×10, moved 0.924 → 1.424 with mean red changing by 0.57.

Type check, 49 tests and the 800×450 browser at ticks 96 → 240 passed. Rechecked winner, damp close-up and second player. Next improve film retention where skin was still nearly unchanged under moisture.

## Portrait 5 · localized moisture

At full moisture, forehead green changed less than one level even while the rest of the face was damp. Reuse the existing filtered coverage and oil mask to retain more of the film across the brow and bridge and reduce their local diffuse contribution. Winner brow mean green dropped 5.03 levels in the full-film test versus 0.26 previously, while the temple changed by 0.28. The ordinary post-point shot changed by at most one level in 212 pixels. In these winner comparisons the nominal dry baseline includes any small activity value from the actual served point when no override is provided.

Inspected the winner at ordinary, half and full activity, the second athlete and the medium tier. Type check, 49 tests and 800×450 entry at ticks 112 → 256 passed. Next address the lack of activity response on the compact tiers.

## Portrait 6 · compact response

Low and medium tiers kept fixed tones throughout a rally. Move local warmth and brow retention into the vertex stage using the same activity and reset signal. The full-activity winner cheek red minus green rose from 70.64 to 78.54 levels on medium and matched on low. Dry medium matched the old sample. The high-tier full-activity frame stayed byte-identical. Inspected both the actual mobile touch entry (390×844, ticks 112 to 256, zero browser errors) and the winner close-up. All 51 material tests passed. Next verify the complete release and native scoring camera on the publication head.

## Combed portraits 1 · tangent compatibility

Checked the exact #71 material tree with the character, animation and lighting from 956c56e. A native service still reached the real winner close-up, now on the other athlete. The new rig supplies combed tangents. Its dry and saturated crown samples were identical at all 26,000 pixels (x340–599, y56–155). Restore activity and strand breakup on this path while leaving the skinned tangent frame intact. In the same region the red mean changed from 49.19 dry to 44.94 saturated. Peak green went from 67 to 70. The dry mean stayed within 0.05 of the new rig default. Inspected both winner samples, the second profile and the game at 800×450 (640×360 buffer, ticks 112 to 256), with no browser errors. Type checking and 52 material tests passed. Next align the fine lines with the two opposing hair sweeps.

## Combed portraits 2 · align to both grooms

The old single slope ran against the swept athlete's locks. Fit angular twist to the bind tangents once per geometry and cache by mesh buffer, including compact alternates. The two match fits were −1.338 and +2.165 rad/m. Compact fits were −1.180 and +1.734 and returning to match restored the initial values. In the winner crown (x344–569, y51–139), red-channel gradient slope −Σgx·gy / Σgx² was −0.438 for the sculpt without fibres. The combined slope moved from −0.288 to −0.383. The isolated fibre difference moved from +0.092 to −0.225. Inspected both athletes and the ordinary reaction. Entry ticks 112 to 256, no browser errors. Type checking, 55 material tests and the added two-athlete swap check passed. Next reduce the regular fringe pattern on exposed roots.

## Combed portraits 3 · sparse roots

The regular crown pattern continued across the lighter painted stubble. Fade the modulation on the current rig's light root paint and blend a finer frequency only when the footprint resolves it. Relative to the unmodified #71-on-956c56e winner, the mean absolute red difference at x450–490, y195–202 dropped from 2.207 to 0.963. The fringe center (x340–413, y183–191) fell from 1.979 to 0.581. The crown retained 2.308 levels from 2.570. Its dry to saturated red mean changed from 49.17 to 44.92. Type checking and 56 tests passed. Checked both profiles, moisture saturation and game ticks 112 to 256 without browser errors. Next fit cartilage transmission to the new pinna.

## Combed portraits 4 · sculpted ear

The old oval transmitted light through the solid center of the new ear. Follow the tilted pinna and lobe, reserving transmission for the projecting rim. On the native winner and alternate profile the inner red means moved by +2.84 and +2.11. No pixels changed outside the ear neighborhoods. Samples used ellipses of radii 31 and 62 pixels centered at (615,330) and (420,276), inner normalized squared radius below 0.16 and remote above 3.3. Entry ticks 112 to 256, both inspected profiles and 56 tests passed. The center now looks too flat under gallery fill. Next model the reduced ambient exposure inside the ear bowl.

## Combed portraits 5 · gallery fill

Reduce the indirect diffuse contribution inside the recessed ear bowl. Pack the cavity and rim into opposite signs of the same varying. Direct glints stay on the original lighting path. Against pass 4 the inner red means dropped 12.80 levels on the winner and 7.09 on the alternate profile. Across normalized squared radii 0.48–0.95 the rim means changed by 0.00 and −0.14. No remote pixels changed. Also verified both comb uniforms on both athletes across mesh swaps. Checked 56 tests, TypeScript, the game at ticks 112 to 256, the native reaction, dry and saturated details, and the alternate profile with no browser errors. Next verify the complete release at the synchronized branch head after director validation of #71.

## Combed portraits 6 · continuous face weights

Comparing compact skin response exposed a regression. On the continuous mesh the neck can be the first joint even when the head carries all the weight in the second slot. Resolve the summed head influence over all four slots and weight the masks accordingly. Mean positive red minus green over x320–619, y300–399 on the winner changed by −0.277 high and −0.002 medium before the fix, then +1.746 high and +2.009 medium under saturation. Low matched medium byte-for-byte at saturation. Added a browser assertion on the response sign and magnitude. Type checking, 56 tests, six views and 390×844 touch entry (ticks 112 to 256, 312×675 buffer) passed without browser errors. Next match the compact hair absorption to the visible wet response.

## Combed portraits 7 · compact hair

The compact grooms kept the same color in the normal and saturated winner. Match the average high-quality absorption at vertices and preserve the standard fragment shader. At full activity the crown red mean moved from 49.99 to 44.96 against 44.92 on high. Low and medium matched byte-for-byte and high was unchanged. Added a paired browser check on signed cheek and hair changes at the same native tick. Type checking and 58 material tests passed. Inspected the touch game (390×844 at ticks 112 to 256), the alternate reaction and both moisture states across the three tiers. Next run all integrated browser assertions, then recheck after branch synchronization.

## Ball 1 · incident light through a hollow shell

The native service at tick 108 showed a hard division between the two hemispheres. In the textured shader, average direct incidence over a narrow angular window and redistribute 7.5% through the cavity. The numerical integral stayed at 0.5 per unit azimuth. In the 960×540 contact replay the largest green step between adjacent rows in x497–512, y255–282 fell from 5.88 to 4.75. The lower five rows rose from 176.35 to 181.29, while the top five changed from 244.59 to 244.09. At the macro lens 20 ticks after contact, the shaded portion lifted 175.73 → 178.59 in a strip to the right of the ink. The largest step there stayed comparable (0.72 to 0.73). A rear macro at impact was blocked by the paddle, so the fixture measures the ball only after separation. Inspected the game at 800×450, ticks 112 to 256, and both contact and macro views. Type checking and 52 tests passed. Next match the compact untextured shell.

## Ball 2 · compact shell

The untextured ball bypassed the hollow shell response. Apply the same angular redistribution and match the mean roughness and powder attenuation without adding any textures. In the post-contact macro strip x531–590, y100–444 the low/high difference across the top fifth fell from 1.19 to 0.03 green levels. Across the lower fifth it fell from 0.55 to 0.09. High remained byte-identical. Checked the 390×844 mobile entry at ticks 112 to 256, low contact and both macro views without browser errors. Type checking and 53 tests passed. Next recover a rotation cue on the unprinted low tier.

## Ball 3 · map-free size stamp

The low-tier macro showed a blank ball even while spinning. Reuse the same 13 pen strokes, arcs and dot as analytic distances, evaluated on the visible part of the printed cap. At x380–541, y130–346 there were 0 pixels below green 140 in the old contact +20 macro and 1,511 in the new one. Between native ticks 127 and 128 the center of that clipped sample moved from y315.1 to 271.0. The centered fixture still reported one draw and zero textures. Checked entry at 800×450 ticks 112 to 256, actual contact, two compact macro ticks, high macro and nine rotation fixtures. Type checking and 54 tests passed. The synthetic 754 rad/s rotation showed repeated edges at five taps. Next filter those rapid sweeps.

## Ball 4 · avoid repeated contours in rapid rotation

Five samples left vertical replicas under a 754 rad/s horizontal spin. Bound the gap to approximately one stroke across the sweep with 5 to 25 steps for moving marks and one for still marks. The first adaptive version selected the sample count per fragment. This caused a new discontinuity at service speed, so use one count across the ball. In the 256×161 inspection crop at (430,154), the mean horizontal five-pixel residual over x95–144, y76–103 fell from 1.456 to 0.526 green levels at 754 rad/s, and from 2.022 to 1.355 at 377 rad/s. Native service regained the continuous arc and numeral edges. The entry progressed from 112 to 256 with no errors. The intermediate pass cleared 54 tests and 24 WebGL fixtures. Recheck all fixtures with the uniform count at release. Next resolve the textured stamp at actual service speeds.

## Ball 5 · across-stroke detail

On 956c56e with the seven combed portrait changes, the contact replay still isolated the ball and the +20 tick inspection showed the same spin orientation. The high-tier size mark blurred horizontally even though the exposure sweep ran almost vertically. Reconstruct the contour from each tap's existing alpha when the tap only travels a fraction of a stroke. At x390–520, y207–319 the 99.5th percentile horizontal green difference rose 46 → 86 while the vertical difference was 25. The count under green 140 changed from 1,918 to 1,554 versus 1,525 for the analytic compact mark. Type checking, 61 tests, game ticks 112 to 256, native contact and adjacent +19 and +20 macros passed. Next recover the same edge on medium.

## Ball 6 · compact cap reconstruction

Medium still spread the ink to 2,093 pixels under green 140, compared with 1,554 on high. Resolve the existing packed cap distance only at moderate shutter travel, then integrate the moving edge. The same measured area was 1,566 medium and 1,525 low. The 99.5th percentile horizontal difference on medium rose from 30 to 64. Confirmed the actual event at tick 108 and all three measured caps with a new browser assertion. Type checking, 61 tests and the game at ticks 112 to 256 passed. Inspected the medium contact and the separated ball across all tiers. Next run the full release on the synchronized branch and check motion on the broadcast replay.
