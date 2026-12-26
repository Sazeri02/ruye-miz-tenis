# 10 · Tournament lighting

The app calls `createModule(ctx)` once, invokes `frame(snapshot, dt, alpha)` before rendering and disposes on scene teardown. The module owns tone mapping, output color space, shadow settings and the lighting group. Arena authors should opt meshes into shadow casting and receiving. Keep the floor at Y=0 and table at TABLE.height. A supplied scene environment is retained. There is no second animation loop.

## Reproduction

Use `npm ci`, `npm test`, `npm run build` and `npm run dev`. Open /tests/lighting/court.html for play, ?view=meter for 12 gray cards and ?view=ceiling for the truss. Read canvas.dataset.meter for projected sample locations' RGB values. The gray cards use sRGB 118, approximately 18% linear reflectance. Y′ values below are weighted display codes (0.2126 R + 0.7152 G + 0.0722 B) in 0–255. They measure the rendered fixture, with pixel rounding and MSAA, and do not establish real-world lux. No private media was incorporated. Source footage transfer failed before decoding, so all targets here are design decisions.

## Iterations

1. The seed entry only showed the Three revision and simulation rate. Added the rig, ten instanced ceiling panels, HDR radiance, snapshot contacts and an isolated court fixture. Chromium SwiftShader showed the table, ball and its contact in play, and two visible banks overhead. Moved the inner meter rows beyond the net silhouette after it occluded samples. Twelve-card Y′ ranges at 1440×810, 1024×576 and 640×360 were 151.7–155.9, 151.7–155.6 and 130.7–135.1. Vitest passed 2 checks and TypeScript passed. Next reduce the 20-code difference across quality tiers.

2. Missing indirect lighting dropped mobile midtones. Compensated the absent probe with a warmer lower hemisphere and brighter sky and reduced shared exposure to 0.90. Chromium meter means were 141.50, 141.00 and 139.22 for high, medium and low, a 2.29-code spread against a 5-code limit. The ball centre measured RGB 182/180/177 on desktop and 182/175/173 at 640×360. Build and 3 tests passed. The low tier still lacked any table shadow. Next ground it without a shadow render target.
