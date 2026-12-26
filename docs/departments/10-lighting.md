# 10 · Tournament lighting

The app calls `createModule(ctx)` once, invokes `frame(snapshot, dt, alpha)` before rendering calls resize with CSS dimensions, and disposes on scene teardown. The module owns tone mapping, output color space, shadow settings and the lighting group. Arena authors should opt meshes into shadow casting and receiving. Keep the floor at Y=0 and table at TABLE.height. A supplied scene environment is retained. There is no second animation loop.

## Reproduction

Use `npm ci`, `npm test`, `npm run build` and `npm run dev`. Open /tests/lighting/court.html for play, ?view=meter for 12 gray cards and ?view=ceiling for the truss. Read canvas.dataset.meter for projected sample locations' RGB values. The gray cards use sRGB 118, approximately 18% linear reflectance. Y′ values below are weighted display codes (0.2126 R + 0.7152 G + 0.0722 B) in 0–255. They measure the rendered fixture, with pixel rounding and MSAA, and do not establish real-world lux. No private media was incorporated. Source footage transfer failed before decoding, so all targets here are design decisions.

## Iterations

1. The seed entry only showed the Three revision and simulation rate. Added the rig, ten instanced ceiling panels, HDR radiance, snapshot contacts and an isolated court fixture. Chromium SwiftShader showed the table, ball and its contact in play, and two visible banks overhead. Moved the inner meter rows beyond the net silhouette after it occluded samples. Twelve-card Y′ ranges at 1440×810, 1024×576 and 640×360 were 151.7–155.9, 151.7–155.6 and 130.7–135.1. Vitest passed 2 checks and TypeScript passed. Next reduce the 20-code difference across quality tiers.

2. Missing indirect lighting dropped mobile midtones. Compensated the absent probe with a warmer lower hemisphere and brighter sky and reduced shared exposure to 0.90. Chromium meter means were 141.50, 141.00 and 139.22 for high, medium and low, a 2.29-code spread against a 5-code limit. The ball centre measured RGB 182/180/177 on desktop and 182/175/173 at 640×360. Build and 3 tests passed. The low tier still lacked any table shadow. Next ground it without a shadow render target.

3. A shadowless mobile table and stepped edges on the desktop floor were visible in play. Combined broad rectangular occlusion and existing contacts in one draw, reduced PCF radius and split occlusion between area and key. In ?view=floor, red codes under the centre versus 1.3 m to the right were 125/177 mobile and 133/178 desktop, exceeding the target 15% drop on both. The low angle still showed dark legs and the ceiling shot showed bright featureless blocks. Build and 4 tests passed. Next refine the visible fixtures.

4. The first hanging lamps read as a single solid white bar from below. Rebuilt them as 40 recessed lenses with side skirts, heat sinks, cross louvres and distinct warm/cool banks. Inspected ?view=ceiling at 1280×720 and ?view=side at 960×540. The grid and two different banks resolve and all fixtures still use two instanced batches. Build and 5 tests passed, desktop meter mean remained 141.50. Next align reflection colours with the new banks and examine close-ups.

5. In ?view=probe, the polished sphere reflected a flat brown lower hemisphere and both overhead strips as cool white. Added direction-dependent table, line, floor and surround radiance, matching each bank colour. Chromium 960×540 and 1280×720 showed a blue table and red floor in both polished and rough spheres, with consistent warm and cool highlights. The meter spread across tiers fell to 1.55 codes or less. Build and 6 tests passed. A thin reflected line breaks up at grazing angles. Next filter the analytic radiance at pixel scale.

6. The unfiltered table stripe appeared dotted on the polished test sphere. Projected texel footprints now weight partial coverage of panels and both edges of the stripe. The 1280×720 reflection showed a continuous line through the middle with some residual aliasing near the rim at 960×540. Mean gray spread was 1.47 codes or less. Updated the bank test to compare mirrored peak channels after filtering, since equal red thresholds bias the cool side. Build and 7 tests passed. Next test the shadow as the ball crosses the edge.

7. The mobile sideline sample jumped from green 177 to 233 on a 2 mm displacement across the edge. Clipped the full projected contact to the table and computed floor occlusion independently. At ?view=edge&mm=-1, 1, 12, 36 the green codes became 177, 181, 212 and 233 at 640×360. The same crossing now changes by four codes. Build and 8 tests passed. Next test resizing and unsupported HDR targets.

8. The local app composite retained desktop maps when resized to portrait. Added tier changes, disposal, a fixed-tier option and an HDR capability check. Verified the portrait transition removes the cast silhouette and keeps the soft footprint. Ten lighting tests passed and the composite passed all 15 tests. Root entry checks at 960×540 and 390×844 reached ticks 176/448, with 99.56%/98.49% of centre samples above the host brightness threshold. The low tier still shows weak grounding below individual shoes. Next bind local contact to posed feet.

## Limits and integration

The seed root at 103eb86 reports Three r180 and 240 Hz only. The fixture calls the actual lighting entry with the shared contract. Full gameplay, supplied venue materials, physical mobile devices, and source-footage matching remain unverified. The static probe assumes a central viewpoint above a blue table on a red court. It cannot capture moving objects. The 640 CSS-pixel tier skips it and the key map. Larger tiers omit the probe if EXT_color_buffer_float is absent. A fixed quality preset can be selected via createLighting(ctx, tier). The isolated fixture uses simple boxes at player positions to check contact. These are test geometry only.

### Local cross-department verification

An isolated local working copy used the architecture release and browser entry checks without modifying shared sources. Source revisions were architecture f2385f6, engine 7359e64, animation c2619b3, rendering 9d1d339, arena fd79896, characters 0645b05, materials 5406ce0 and broadcast 8884517. Emscripten 4.0.10 and CMake 3.31.6 built the WASM. These unmerged branches exercise the actual root, camera, material pipeline and player poses together. The check only establishes scene startup and presentation, without active match or real device measurements.
