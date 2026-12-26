# 14 · Garment motion

The presentation module exports `createModule(ctx)` through `src/cloth/index.ts`.
Run its frame hook after the rig is posed. Set `mesh.userData.cloth` to
`'jersey'`, `'sleeve'` or `'shorts'` on an independently animated Y-up mesh.
For direct ownership, use `bindGarment(mesh, kind)` and call `update(dt)` in
seconds, `reset()` on replay cuts and `dispose()` at teardown. Choose one
binding method. The simulation never writes engine state.

The authored mesh includes gravity in its rest pose. Acceleration of the
world transform, including angular changes about a parent joint, drives
a damped local Verlet simulation. The upper attachment stays fixed. A
per-particle normal constraint stands in for the body under the cloth.
It assumes the garment fits and does not model self-contact or arm-to-torso
contact. The mesh must use fixed positive scale. Tunings are design values.
No footage measurements were available for calibration.

## Iteration record

Run `npm test -- tests/cloth` and `npm run build`. The fixture in
`tests/cloth/fixture.ts` mounts a minimal shoulder and torso rig. Browser
inspections use the Vite root and load that fixture in Chromium with WebGL2,
a hemisphere light and two directional lights. Timings are measured CPU
updates on this host, excluding rendering. The initial app only displays
its revision and tick rate, so these are isolated integration checks.

1. No garment response in baseline 103eb86. Added welded mesh constraints,
   motion sampling, rendering updates, recovery, cleanup and fixture. Build and
   five tests passed. Over 480 browser frames the shirt reached 27.05 mm against
   a 33 mm limit. Left-front and right-rear views revealed a smooth tube with
   barely visible bias folds and a detached looking open sleeve. Next, exercise
   an anatomical silhouette and more localized compression folds.

2. The low-contrast planar shading in 3612d7e obscured the drape. Replaced
   uniform ripples with asymmetric waist and underarm ridges on a normalized
   ellipse. Added a denser contoured test torso with both arms. Five tests and
   build passed. Two Chromium views now show diagonal gathering near the waist
   and an open shoulder gap on the fixture. Peak travel was 27.58 mm.
   Median update time for 1,900 particles was 2.7 ms during a parallel build.
   Next, reduce the cost of the dense mesh and measure separately.

3. On an isolated rerun 06f7653 took 1.7 ms median and 4.1 ms p95 to
   update one dense test rig. Cached edge mass factors, skipped pinned
   particles and replaced per-frame geometry normal reconstruction with
   direct accumulation on the welded topology. Same 480-frame Chromium
   run measured 0.9 ms median and 2.5 ms p95 with 27.58 mm peak travel.
   Front and rear views retained the folds and shoulder gap. Normals
   agreed with Three above 0.99999 dot away from UV seams. Six tests and
   build passed. Next, drive the character team's skinned mesh directly.

4. The character team's jersey contains the sleeves and uses skinning, so
   root-only motion on 74d9545 missed stroke forces. Added named skinned
   jersey/shorts discovery and weight-blended acceleration from bone transforms.
   The vertex buffers stay in bind space and the GPU applies the original skin.
   Build and seven tests passed. In a separate checkout with characters
   0d5c320, Chromium rendered the posed 23,792-triangle athlete front and rear
   with 11.75 mm peak sleeve travel, 0.6 ms median CPU and 1.1 ms p95 for one
   player over 300 measured frames. The rear hem visibly intersects the
   waistband. Next, fit the outer layer to clear overlapping apparel.
