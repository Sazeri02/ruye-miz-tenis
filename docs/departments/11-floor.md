# Court flooring

The [reference ledger](../reference/observations.json) puts the table at
31–32% of the width in the cool broadside view. The
[calibration notes](../reference/calibration.md) call for matte charcoal
and muted teal-gray courts with restrained highlights. At that scale a weld
should barely register. The finish becomes clearer along the shoe shadow.

| Before at `8f98c201` | After |
| --- | --- |
| ![Opening court before](11-floor/court-before.jpg) | ![Opening court after](11-floor/court-after.jpg) |
| ![Planted shoe before](11-floor/contact-before.png) | ![Planted shoe after](11-floor/contact-after.png) |

These are Chromium WebGL2 captures of the game. The top row shows the
release at `/` at 1280 × 720 with animation timestamps held constant for
tick zero. The bottom row shows the 800 × 450 lighting fixture at the flat
shoe pose. The fixture uses the player rig, court and contact lighting.
The images are documentation only.

## Construction and finish

The 12 mm slab keeps the existing 8.55 × 15.55 m footprint. Four shallow
welds follow the five roll positions in the original dye map. Top vertices
and end caps share the same profile. The shoulders stay at Y = 0 and the
centre of each 24 mm wide transition sits 0.24 mm below the surface. When a pixel
covers both slopes, the shader blends their normals back towards vertical
to avoid alternating bright and dark lines as the camera moves.

The existing 1 MiB map carries dye and roughness. Curved marks change both
channels. Darker rubber transfer polishes the surface and pale abrasions
scatter light. The seed stays local to the mat, so replay and venue creation
order have no effect. A repeating 32 KiB slope texture supplies fine relief
at close range. The RMT stencil uses its own matte finish in the same draw.
Texture sizes exclude mipmaps.

The weld profile, wear pattern, 2 mm grain pitch and roughness values are
art choices. The floor has no effect on collision, foot grip or match state.

## Checking the finish

After the [release build](../../README.md#build), run from the repository root.

```sh
npm test -- tests/arena
node tests/arena/webgl.mjs --app
node tests/lighting/floor.mjs
CAPTURE=/tmp/blue- node tests/lighting/footwork.mjs blue
CAPTURE=/tmp/teal- node tests/lighting/footwork.mjs graphite
```

With the dev server running, open `/tests/arena/#reflection`. Inspect
`canvas.dataset.reflection` for the change in mean linear RGB levels when
a white light moves from the camera side to the mirror angle. The test
keeps incidence fixed and samples the isolated floor in an offscreen target.
The visible canvas retains the broadside view. Use
`/tests/arena/?venue=graphite#reflection` for the second finish.

On Chromium 156 with SwiftShader, blue paint and nearby bare vinyl showed
nearly equal responses before (82.0 and 82.5 levels). The revised print
measured 65.1 against 82.5 on the bare roll. The polished zone measured
129.4 against 79.8 away from the players. These are test renderer readings
in a controlled light setup. The game uses the arena lights.
