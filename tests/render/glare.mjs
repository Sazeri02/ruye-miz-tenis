// Compare the authored blue ribbon, matte floor, shirt and graphite alternate
// with scattering disabled/enabled. The fixture keeps pose and lighting fixed.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 5218 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text());
  });
  for (const shot of ['blue', 'graphite', 'upper']) {
    const query = shot === 'upper' ? 'detail=upper' : 'venue=' + shot;
    await page.goto(server.resolvedUrls.local[0] + 'tests/render/?studio&shot=broadside&render=high&' + query);
    await page.waitForSelector('canvas[data-report]');
    const metrics = await page.evaluate(async shot => {
      const url = performance.getEntriesByType('resource').find(r => r.name.includes('/tests/render/fixture.ts')).name;
      const { profileFrame } = await import(url);
      const gl = document.querySelector('canvas').getContext('webgl2');
      function capture(glare) {
        const { hdr, calls, width, height } = profileFrame({ glare });
        if (!hdr || width !== 640 || height !== 360) throw Error('Expected HDR at native size');
        const data = new Uint8Array(width * height * 4);
        gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
        if (gl.getError()) throw Error('Readback failed');
        return { data, calls };
      }
      const a = capture(0), b = capture(.045);
      const patch = (x, y, width, height) => {
        const rgb = [0, 0, 0];
        let peak = 0;
        for (let py = y; py < y + height; py++) {
          for (let px = x; px < x + width; px++) {
            const i = 4 * ((359 - py) * 640 + px);
            for (let k = 0; k < 3; k++) rgb[k] += b.data[i+k] - a.data[i+k];
            peak = Math.max(peak, .2126 * b.data[i] + .7152 * b.data[i+1] + .0722 * b.data[i+2]);
          }
        }
        return { rgb: rgb.map(c => c / (width * height)), peak };
      };
      return {
        extra: b.calls - a.calls,
        ...(shot === 'upper' ? { skin: patch(364, 74, 37, 41), shirt: patch(300, 163, 99, 55) } : {
          ribbon: patch(70, 110, 175, 10), ball: patch(284, 201, 9, 9),
          table: patch(252, 218, 58, 18), floor: patch(64, 293, 506, 62),
        }),
      };
    }, shot);
    console.log(shot, JSON.stringify(metrics));
    assert.equal(metrics.extra, 3);
    const limit = (region, bound) => assert.ok(region.rgb.every(v => Math.abs(v) < bound));
    if (shot === 'upper') {
      limit(metrics.skin, 1);
      limit(metrics.shirt, 1);
    } else {
      limit(metrics.table, .5);
      limit(metrics.floor, .2);
      assert.ok(metrics.ball.peak > 210);
      if (shot === 'blue') assert.ok(metrics.ribbon.rgb[2] > .5);
    }
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + shot + '.png' });
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
