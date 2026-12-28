# Grandstand camera review

The first two rows show the release game. The last row isolates the geometry with
the arena fixture's lights. Each image opens at its original browser size.

| View | Main at `8f98c201` | Revised stands |
| --- | --- | --- |
| Blue match · 1280 × 720 | [![Original blue match](before-match.jpg)](before-match.jpg) | [![Blue match with stepped aisles](after-match.jpg)](after-match.jpg) |
| Graphite match · 640 × 360 | [![Original compact match](before-compact.jpg)](before-compact.jpg) | [![Graphite match with stepped aisles](after-compact.jpg)](after-compact.jpg) |
| Section 4 · 1280 × 720 | [![Original aisle](before-aisle.jpg)](before-aisle.jpg) | [![Handrails, treads and recessed doors](after-aisle.jpg)](after-aisle.jpg) |

## Inspect in the browser

Build with the [project instructions](../../../README.md#build). Run
`npm run dev` for the fixture routes.

- Open `/` or `/?venue=graphite` for a match. Check the stair openings behind the umpire.
- Open `/tests/arena/?venue=blue#aisle` for the section number and the rail feet.
- Change the fragment to `#bank` for the full rake or `#concourse` for the recessed doors.
- Run `npm test -- tests/arena` and `node tests/arena/webgl.mjs --app` after a release build.

These are direct Playwright screenshots of the game and fixture in Chromium
with SwiftShader. For both match pairs a controlled animation clock advanced
by 100 ms per frame and stopped when the canvas presented tick 160. Both builds
loaded the real WASM engine. The blue drawing buffer was 768 × 432 and the
graphite buffer was 512 × 288. The JPEGs are review images only.

The [reference ledger](../../reference/observations.json) puts the cool
broadside table at 31–32% of the picture width, between about 53% and 67%
of its height. The project's screen detector returned 31.63%, 52.78% and
66.94% on both lossless blue match captures. The original seven rows and
550 mm seat spacing remain. The 1.06 m stair width, 440 mm tread, 182.5 mm
rise and 38 mm rail section are design choices fitted to those rows.

## Rendering cost

Blue arena fixture, one colour pass. The standard compact cut uses a 640 × 360
drawing buffer. These counts exclude the rest of the match and shadow passes.

| View | Before · triangles / draws | After · triangles / draws |
| --- | ---: | ---: |
| Broadcast | 60,823 / 47 | 58,687 / 48 |
| Compact broadcast | 40,430 / 45 | 38,294 / 46 |
| Aisle | 26,098 / 25 | 23,656 / 26 |

The complete blue venue grows by 568 triangles before camera selection.
Fitting bounds to the scaled treads, doors and glass reduces the geometry
submitted in these views. Hardware frame time remains unmeasured.
