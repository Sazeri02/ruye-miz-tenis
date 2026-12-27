# Skin under the arena lights

These are unscaled Chromium captures of the game's lit 3D athletes. The left
column uses `8f98c201edb4231c794522815c82e2116dfdd114`. Both columns use the
blue venue, high material quality and the medium renderer at 960 × 540.

| Before | After |
| --- | --- |
| ![Winner at tick 652 before](winner-before.png) | ![Winner at tick 652 after](winner-after.png) |
| ![Wet forearm before](arm-before.png) | ![Wet forearm after](arm-after.png) |

The [reference ledger](../../reference/calibration.md#broadcast-direction)
describes a cooler blue court and a warmer charcoal court. It provides no
skin measurements. The scattering widths, surface roughness and facial masks
are artistic choices. The shader approximates local light spread and does
not trace light through the mesh.

## Reproduce the comparison

Follow the [build instructions](../../../README.md), run `npm run release`
and start `npm run dev`. Use a 960 × 540 desktop viewport at pixel ratio 1.
Wait for `canvas[data-ready="high"]` before capturing either route.

| Studio route | Frame and screenshot rectangle in CSS pixels |
| --- | --- |
| `/tests/materials/studio.html?shot=winner&detail` | The broadcast director cuts after a simulated point. At tick 652 capture (268, 146), size 403 × 394. |
| `/tests/materials/studio.html?shot=contact&moisture=1` | The contact camera frames a fixed pose at tick 12. This deliberately forces full moisture for inspection. Capture (185, 74), size 291 × 319. |

Look at the shadow transition below the cheekbone, the ear rim and the width
of the forearm reflection. Remove `&moisture=1` to check the dry arm. Append
`&venue=graphite` to either route to compare the warmer venue. For a real
paddle event use `?shot=impact`.

## Automated checks

Run `node tests/materials/browser.mjs` to check the angular response under
white and colored lights. With the specular layers disabled, the integral
over the light cosine should equal half of each input channel. The translation
fixture also checks half-pixel motion under front and side keys, dry and wet.
Run `node tests/materials/studio.mjs` for the animated characters and
`node tests/lighting/motion.mjs` for the cuts in both venues.
