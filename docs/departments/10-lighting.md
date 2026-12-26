# 10 · Tournament lighting

The app calls `createModule(ctx)` once, invokes `frame(snapshot, dt, alpha)` before rendering and disposes on scene teardown. The module owns tone mapping, output color space, shadow settings and the lighting group. Arena authors should opt meshes into shadow casting and receiving. Keep the floor at Y=0 and table at TABLE.height. A supplied scene environment is retained. There is no second animation loop.

## Reproduction

Use `npm ci`, `npm test`, `npm run build` and `npm run dev`. Open /tests/lighting/court.html for play, ?view=meter for 12 gray cards and ?view=ceiling for the truss. Read canvas.dataset.meter for projected sample locations' RGB values. The gray cards use sRGB 118, approximately 18% linear reflectance. Y′ values below are weighted display codes (0.2126 R + 0.7152 G + 0.0722 B) in 0–255. They measure the rendered fixture, with pixel rounding and MSAA, and do not establish real-world lux. No private media was incorporated. Source footage transfer failed before decoding, so all targets here are design decisions.

## Iterations

1. The seed entry only showed the Three revision and simulation rate. Added the rig, ten instanced ceiling panels, HDR radiance, snapshot contacts and an isolated court fixture. Chromium SwiftShader showed the table, ball and its contact in play, and two visible banks overhead. Moved the inner meter rows beyond the net silhouette after it occluded samples. Twelve-card Y′ ranges at 1440×810, 1024×576 and 640×360 were 151.7–155.9, 151.7–155.6 and 130.7–135.1. Vitest passed 2 checks and TypeScript passed. Next reduce the 20-code difference across quality tiers.

2. Missing indirect lighting dropped mobile midtones. Compensated the absent probe with a warmer lower hemisphere and brighter sky and reduced shared exposure to 0.90. Chromium meter means were 141.50, 141.00 and 139.22 for high, medium and low, a 2.29-code spread against a 5-code limit. The ball centre measured RGB 182/180/177 on desktop and 182/175/173 at 640×360. Build and 3 tests passed. The low tier still lacked any table shadow. Next ground it without a shadow render target.

3. A shadowless mobile table and stepped edges on the desktop floor were visible in play. Combined broad rectangular occlusion and existing contacts in one draw, reduced PCF radius and split occlusion between area and key. In ?view=floor, red codes under the centre versus 1.3 m to the right were 125/177 mobile and 133/178 desktop, exceeding the target 15% drop on both. The low angle still showed dark legs and the ceiling shot showed bright featureless blocks. Build and 4 tests passed. Next refine the visible fixtures.

4. The first hanging lamps read as a single solid white bar from below. Rebuilt them as 40 recessed lenses with side skirts, heat sinks, cross louvres and distinct warm/cool banks. Inspected ?view=ceiling at 1280×720 and ?view=side at 960×540. The grid and two different banks resolve and all fixtures still use two instanced batches. Build and 5 tests passed, desktop meter mean remained 141.50. Next align reflection colours with the new banks and examine close-ups.
