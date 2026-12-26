import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 5221 } });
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
  await page.goto(server.resolvedUrls.local[0] + 'tests/render/?shot=broadside&render=high');
  await page.waitForSelector('canvas[data-report]');
  const results = [];
  const sizes = [[640, 360], [641, 361], [642, 362], [643, 363],
    [512, 288], [960, 540], [1280, 720]];
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(w => document.querySelector('canvas').width === w, width);
    const measurement = await page.evaluate(async () => {
      const url = performance.getEntriesByType('resource').find(r => r.name.includes('/tests/render/fixture.ts')).name;
      const { meterLight } = await import(url);
      const gl = document.querySelector('canvas').getContext('webgl2');
      const cx = .86 * innerWidth, cy = .16 * innerHeight;
      const x0 = Math.round(cx) - 36, y0 = Math.round(cy) - 36;
      function read(glare) {
        const info = meterLight(.86, .16, glare);
        if (!info.hdr || info.width !== innerWidth) throw Error('Expected HDR at native size');
        const data = new Uint8Array(72 * 72 * 4);
        gl.readPixels(x0, innerHeight - y0 - 72, 72, 72, gl.RGBA, gl.UNSIGNED_BYTE, data);
        if (gl.getError()) throw Error('Light measurement failed');
        return data;
      }
      const base = read(0), lit = read(.18);
      let sum = 0, sx = 0, sy = 0, moment = 0;
      for (let y = 0; y < 72; ++y) for (let x = 0; x < 72; ++x) {
        const i = 4 * ((71 - y) * 72 + x);
        const power = Math.max(0, lit[i + 1] - base[i + 1] - 1);
        const dx = x0 + x + .5 - cx, dy = y0 + y + .5 - cy;
        if (dx * dx + dy * dy > 32 * 32) continue;
        sx += dx * power;
        sy += dy * power;
        moment += (dx * dx + dy * dy) * power;
        sum += power;
      }
      return { width: innerWidth, dx: sx / sum, dy: sy / sum, sum, rms: Math.sqrt(moment / sum) / innerHeight };
    });
    results.push(measurement);
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + width + '.png' });
  }
  console.table(results);
  for (const { dx, dy, sum, rms } of results) {
    assert.ok(Math.abs(rms / results[0].rms - 1) < .05, 'Scatter varies with resolution');
    assert.ok(sum > 1000);
    assert.ok(Math.hypot(dx, dy) < .5);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
