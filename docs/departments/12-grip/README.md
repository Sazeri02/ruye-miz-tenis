# Shakehand grip at paddle scale

These are raw Chromium screenshots of the Three.js character fixture using
the release WASM replay and the [match paddle](../../../src/app/paddles.ts).
The baseline uses `8f98c201edb4231c794522815c82e2116dfdd114` with only
the new [fixture camera](../../../tests/characters/fixture.ts) copied over.
Each pair uses the same viewport, light, player, input stream and tick.

| Pose | Before | After |
| --- | --- | --- |
| Red face · wide 440 · player 1 | ![Index and curled fingers before](red-before.jpg) | ![Index pad and graduated wrap after](red-after.jpg) |
| Black face · opening 44 · player 0 | ![Thumb root and shaft before](black-before.jpg) | ![Thumb pad and nails after](black-after.jpg) |
| Edge · centre 436 · player 0 | ![Cuff cutting across the handle before](return-before.jpg) | ![Cuff behind the palm after](return-after.jpg) |
| Compact · opening 44 · player 0 | ![Compact thumb seam before](compact-before.jpg) | ![Compact thumb join after](compact-after.jpg) |

## Reproduce the views

Run `npm run release`, then `npm run dev`. Open each path on the dev server.
The first three use 840 × 620 and the last uses 640 × 480, at device scale 1.
Capture once the canvas has `data-complete="true"`. Its `data-trace` records
the maximum hand vertex residual in metres during rally frames.

```text
/tests/characters/?grip&materials&macro&trace=440&scenario=wide&angle=35&side=1
/tests/characters/?grip&materials&macro&trace=44&scenario=opening&angle=120&side=0
/tests/characters/?grip&materials&macro&trace=436&scenario=centre&angle=90&side=0
/tests/characters/?grip&materials&macro&trace=44&scenario=opening&angle=145&side=0
```

The fixture presents every fourth simulation tick. Add `&from=430&hz=240`
to the centre view to inspect all seven consecutive poses through tick 436.
The camera follows the paddle, with the key light's shadow volume narrowed
to 0.9 m for inspection. Match lighting and broadcast framing are unchanged.

## Fit checks

| Check | Before | After |
| --- | ---: | ---: |
| Rigid hand triangles intersecting the paddle per detail level | 20 of 1,520 | 0 of 1,530 |
| Lowest sampled signed handle facet offset | −0.402 mm | +0.145 mm |
| Nearest thumb / index vertex to its rubber | 0.664 / 0.467 mm | 0.110 / 0.100 mm |
| Projected thumb / index pad area within 0.35 mm | 0 / 0 mm² | 70.5 / 76.0 mm² |
| Player poses with a wrist or cuff triangle entering the clearance envelope | 11,423 of 11,536 | 0 of 11,536 |

The area sums whole triangles inside the rubber perimeter whose three
vertices lie in the stated band. The wrist check clips posed triangles
against the shaft expanded to include the end band and the blade with
rubber thickness extended to its rim. One player at one tick and one
detail level counts once. The four [service inputs](../../../tests/characters/cases.ts)
each run from tick 0 through 720 for both players and both levels.
The baseline totals use the same checks on the old character geometry.

```sh
npm test -- tests/characters/grip.test.ts --silent=false
QA_RELEASE=1 CHARACTER_HZ=240 npm test -- tests/characters/rally.test.ts tests/qa/grip.test.ts tests/qa/lowGrip.test.ts tests/qa/view.test.ts
```

The [reference ledger](../../reference/observations.json) puts the players
at 25–30% of frame height in the broadside view. It supplies no finger
dimensions. Finger lengths, crease offsets and nail shapes are authored
to fit the game geometry. The pads stay rigid in paddle space. Near-contact
area describes the rendered mesh and does not measure pressure. The
unchanged 20 mm grip gate separately checks joint alignment.
