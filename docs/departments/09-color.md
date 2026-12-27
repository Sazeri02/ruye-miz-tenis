# Broadcast colour

The [calibration ledger](../reference/calibration.md#broadcast-direction) describes a cool blue court and a warmer graphite court. It does not specify their white points, exact hues or exposure. The gains and curve here are choices for those two game venues. The only images below are Chromium renders of the game.

## Where the grade runs

For a venue using Three's Neutral mapping, the presenter applies a fixed linear-sRGB transform at the existing display stage. The direct path uses the material's tone mapping step. HDR applies it once after resolving the scene, still history and optical scatter. No extra draw, render target, per-frame meter or object mask is involved. The host's exposure and `renderEV` adjustment still apply. Score graphics in the DOM are unchanged.

Twelve horizontal matte gray cards under the mixed banks guided the white balance. A common gain keeps dark channels visible. Additional saturation fades out before the midtones. Above the knee, a shared RGB scale rolls off peaks and brings pale glints toward white faster than coloured trim.

Three r180 has a shared shader chunk for custom tone mapping. The presenter borrows its unused slot during synchronous submission and restores the original in `finally`. It leaves an occupied slot and other host curves alone. Check `tests/render/grade.test.ts` and the WebGL test below when upgrading Three. If the slot changes, the presenter falls back to the host curve.

## Match and portrait

| Shot | Base `8f98c201` | Graded |
| --- | --- | --- |
| Serve, default release, 960 × 540 | ![Original serve](09-color/before-serve.jpg) | ![Graded serve](09-color/after-serve.jpg) |
| Near player, high, 640 × 360 | ![Original portrait](09-color/before-portrait.jpg) | ![Graded portrait](09-color/after-portrait.jpg) |

The serve is the production entry at `/` with Space pressed after the first submission. Playwright advanced the browser clock in 64 ms steps. Both images show submitted tick 124, before adaptive downscaling. The portrait uses the same fixed pose on both builds at `/tests/render/?studio&shot=broadside&render=high&detail=upper`. The JPEGs are for inspection. Measurements use lossless readback.

## Reproduce

Run `npm ci` and `npm run release` as described in the README. With Chromium available, run

```sh
node tests/render/grade.mjs
node tests/render/glare.mjs
node tests/render/motion.mjs
node tests/lighting/motion.mjs
npm run test:entry
```

The first check renders 12 lit gray cards, a linear signal ramp, coloured highlights and the two authored skin paints. It checks an exposure change, switches between direct and HDR and draws the host's own Neutral program around graded submissions. The next checks exercise real venues, projected ball positions, athlete masks and the production match. When comparing skin, a change in RGB divided by the channel sum is a cast diagnostic. It cannot establish physical skin colour under unknown illumination.
