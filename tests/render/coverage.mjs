// Temporal stability companion to motion.mjs. Run with node tests/render/coverage.mjs.
// The arena, lighting and materials are the same ones used by the match.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const errors = [];
  for (const [shot, tier] of [['end', 'medium'], ['end', 'high'], ['broadside', 'high']]) {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(server.resolvedUrls.local[0] + 'tests/render/?studio&shot=' + shot + '&render=' + tier);
    await page.waitForSelector('canvas[data-report]', { timeout: 90000 });
    if (process.env.CAPTURE && shot === 'end') await page.screenshot({
      path: process.env.CAPTURE + tier + '.png',
      clip: { x: 176, y: 110, width: 280, height: 152 },
    });
    const result = await page.evaluate(async shot => {
      const url = performance.getEntriesByType('resource').find(r => r.name.includes('/tests/render/fixture.ts')).name;
      const { edgeFrame, motionFrame } = await import(url);
      const gl = document.querySelector('canvas').getContext('webgl2');
      const pixels = new Uint8Array(640 * 360 * 4);
      function capture(stats) {
        if (stats.accumulated || stats.width !== 640 || stats.height !== 360) throw Error('Expected live native-size frame');
        gl.readPixels(0, 0, 640, 360, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        if (gl.getError()) throw Error('Failed to read frame');
        const luma = new Float32Array(640 * 360);
        for (let i = 0; i < luma.length; i++)
          luma[i] = .2126 * pixels[4 * i] + .7152 * pixels[4 * i + 1] + .0722 * pixels[4 * i + 2];
        return { ...stats, at: (x, y) => luma[(359 - y) * 640 + x] };
      }
      // Second differences cancel a constant-rate luma change during the pan.
      function patch(frames, left, top, width, height) {
        const first = frames[0];
        let sum = 0, mean = 0, square = 0;
        for (let y = top; y < top + height; ++y) for (let x = left; x < left + width; ++x) {
          mean += first.at(x, y);
          square += first.at(x, y) ** 2;
          for (let i = 2; i < frames.length; ++i)
            sum += (frames[i].at(x, y) - 2 * frames[i - 1].at(x, y) + frames[i - 2].at(x, y)) ** 2;
        }
        const n = width * height;
        mean /= n;
        return { mean, deviation: Math.sqrt(square / n - mean * mean), flicker: Math.sqrt(sum / (n * (frames.length - 2))) };
      }

      if (shot === 'broadside') {
        // Same camera and ball path as motion.mjs, here with both endpoints.
        const athletes = mode => {
          const frames = Array.from({ length: 13 }, (_, i) => capture(motionFrame(i, mode)));
          return { left: patch(frames, 149, 151, 73, 131), right: patch(frames, 425, 149, 53, 130) };
        };
        const raw = athletes('raw');
        const live = athletes('live');
        const frame = motionFrame(6, 'live');
        return { raw, live, hdr: frame.hdr };
      }

      const frames = Array.from({ length: 13 }, (_, i) => capture(edgeFrame(i / 12)));
      const first = frames[0];
      // Return to the original lens, move the ball left and put it back.
      // The very first frame after that move must match an independent draw.
      const repeat = capture(edgeFrame(0));
      const moved = capture(edgeFrame(0, -.32));
      const restored = capture(edgeFrame(0));
      let staticError = 0, ghost = 0, peak = 0, contrast = 0;
      for (let y = 0; y < 360; ++y) for (let x = 0; x < 640; ++x) {
        const change = Math.abs(first.at(x, y) - repeat.at(x, y));
        staticError = Math.max(staticError, change);
        if (Math.hypot(x - moved.x, y - moved.y) < 6) {
          ghost = Math.max(ghost, Math.abs(restored.at(x, y) - first.at(x, y)));
          contrast = Math.max(contrast, moved.at(x, y) - first.at(x, y));
          peak = Math.max(peak, moved.at(x, y));
        }
      }
      return {
        staticError, ghost, peak, contrast, samples: first.samples, hdr: first.hdr, calls: first.calls,
        // Keep tape, posts, centre line and ball outside the weave patch.
        weave: patch(frames, 238, 154, 65, 10), stripe: patch(frames, 310, 181, 14, 63),
        border: patch(frames, 254, 114, 130, 9), table: patch(frames, 250, 186, 40, 40),
      };
    }, shot);
    console.log(shot, tier, result);
    assert.equal(result.hdr, tier === 'high');
    if (shot === 'broadside') {
      for (const side of ['left', 'right']) {
        assert.ok(result.live[side].deviation > .9 * result.raw[side].deviation, 'Lost athlete contrast');
        assert.ok(result.live[side].flicker < result.raw[side].flicker, 'Unstable athlete silhouette');
      }
      if (process.env.CAPTURE) await page.screenshot({
        path: process.env.CAPTURE + 'broadside.png',
        clip: { x: 153, y: 150, width: 333, height: 128 },
      });
      await page.close();
      continue;
    }
    assert.equal(result.staticError, 0);
    assert.equal(result.ghost, 0);
    assert.ok(result.peak > 190 && result.contrast > 80, 'Missing moving ball');
    // Keep real contrast in all three patches. A blank or blurred surface
    // must not pass the motion limits simply by erasing the feature.
    assert.ok(result.table.mean - result.weave.mean > 6, 'Lost net opacity');
    assert.ok(result.stripe.deviation > 20 && result.border.deviation > 30, 'Lost paint contrast');
    assert.ok(result.weave.flicker < (result.hdr ? .65 : 1.4), 'Unstable yarn');
    assert.ok(result.stripe.flicker < 3.5, 'Unstable centre stripe');
    assert.ok(result.border.flicker < 16.5, 'Unstable far border');
    await page.close();
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
