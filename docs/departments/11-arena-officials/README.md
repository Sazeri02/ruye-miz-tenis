# Courtside umpire

The [broadcast observations](../../reference/calibration.md#broadcast-direction) place the official behind the centre of the net. The existing game camera, position of the score display and timing of the point signal are unchanged. The chair proportions, upholstery, clothing and clearances are original design choices in game metres. No source footage was used for these images.

## Chromium comparison

The first pair shows the production entry at 960 × 540, tick 96. The remaining pairs are centred screenshot clips from the 1280 × 720 arena fixture with its own lights. These inspection views expose details usually hidden by the score cabinet or the broadcast cut to the winning player.

| Before | After |
| --- | --- |
| ![Exhibition at serve on the base build](play-before.jpg) | ![Exhibition with the new umpire station](play-after.jpg) |
| ![Side view with the original pedestal and closed desk](chair-before.jpg) | ![Seat, leg support and open desk braces in profile](chair-after.jpg) |
| ![Original desk at 10–8](station-before.jpg) | ![Revised desk with the same 10–8 display](station-after.jpg) |
| ![Original point signal](point0-before.jpg) | ![Raised forearm with its shirt cuff and uniform badge](point0-after.jpg) |

## Recheck the fit

Run `npm run dev` and visit the following routes in a 1280 × 720 browser. For the original geometry, use `8f98c201edb4231c794522815c82e2116dfdd114` with only the two new camera cases from `tests/arena/fixture.ts`.

| Route | Pose | Centred clip width |
| --- | --- | ---: |
| `/tests/arena/?venue=blue#chair` | Side view, tick 144 | 454 px |
| `/tests/arena/?venue=blue#station` | Three-quarter view, tick 144 | 500 px |
| `/tests/arena/?venue=blue#point0` | Point at tick 120, held signal at tick 240 | 690 px |

Use `#point1` to inspect the opposite arm. Run `npm test -- tests/arena` for the cushion, shoe, knee and wrist checks. After `npm run release`, run `node tests/arena/webgl.mjs --app` to check both venue palettes, camera cuts and instance uploads.
