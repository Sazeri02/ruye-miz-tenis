# 23 · Architecture and integration

## Cycle 1 · Browser to C++ boundary

The seed exported only the timestep. Added a versioned field-wise snapshot and event ABI, strict decoder, per-tick dispatch, Three module host and a static alignment fixture for standalone builds. npm audit dropped from four findings to zero after dev-tool updates. CMake native ran 480 ticks. npm test passed 2 cases, npm run release and CAPTURE=../cycle1- npm run test:entry passed Chromium WebGL2 at 960×540 (tick 76) and 390×844 (143) with one WASM response. Inspection showed cropped portrait net ends and support posts intersecting the top. Address projection and alignment next. No gameplay is inferred from calibration ticks.

## Cycle 2 · Projection and occlusion

Cycle 1 (b4e87b444d927758266d239725998172e6991000) cut off the net in portrait. Fit the projected court bounds when no broadcast rig is installed. Corrected leg height, net visibility and shadow depth cues. Three tests passed including 72 projected points within the 7% inset at six aspects. npm run build and the entry check reached ticks 144/292. Both Chromium views showed complete net ends and clean tabletop corners. The independent composite with arena but without lighting passed 71 tests yet produced an almost black court. Next separate lighting and ball ownership from the fallback table and assert luminance.

## Cycle 3 · Partial integration

With d04cb65989e12e4f2950fbc0dcf166a6fef8ad1e the arena replaced both the ball and light rig. Split those responsibilities, reuse the materials library if present and check central court luminance at 2,048 samples in each browser view. Standalone ticks 192/464 with 100% lit. The previously dark composite now reached 100%/94.1% with legible table, ball and net. A disposable overlay of all 24 peer branches passed 115 Vitest tests and built WASM, reaching ticks 176/432 with 99.4%/97.4% lit. Both views showed two athletes, scoreboard and arena. The independent rig and renderer presentation hooks still need coordination. These tests do not establish playable rallies.
