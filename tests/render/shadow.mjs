// Paused accumulation on the integrated court. Each step renders to WebGL
// before sampling the counters. No renderer handles are exposed by the app.
import assert from 'node:assert/strict';
import { rejectColorOnce } from './reject-color.mjs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 5250 } });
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
  const fault = Boolean(process.env.REJECT_HISTORY);
  const glare = Boolean(process.env.REJECT_GLARE);
  if (glare || fault) await page.addInitScript(rejectColorOnce, glare ? 4 : 1);
  await page.goto(server.resolvedUrls.local[0] + 'tests/render/?studio&headroom&shot=broadside&render=high&renderAO=.55');
  await page.waitForSelector('canvas[data-report]');
  const samples = [];
  for (let i = 0; i < 12; i++) {
    const result = await page.evaluate(async i => {
      const url = performance.getEntriesByType('resource').find(r => r.name.includes('/tests/render/fixture.ts')).name;
      const { shadowProbe } = await import(url);
      const gl = document.querySelector('canvas').getContext('webgl2');
      const { targetBytes, accumulated, calls, triangles, automatic, clear, hdr, fallback, samples: msaa } = shadowProbe(i);
      gl.readPixels(5, 5, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      if (gl.getError()) throw Error('WebGL error after still presentation');
      return { targetBytes, accumulated, calls, triangles, automatic, clear, hdr, fallback, msaa };
    }, i);
    samples.push(result);
    if ([0, 7, 11].includes(i) && process.env.CAPTURE)
      await page.screenshot({ path: process.env.CAPTURE + i + '.png' });
  }
  console.table(samples);
  assert.ok(samples.every(s => s.automatic && s.clear));
  if (glare) {
    assert.ok(samples.every(s => s.hdr && s.fallback === 'no-glare'));
    assert.equal(samples[11].targetBytes, 640 * 360 * 12 * (1 + samples[11].msaa));
  }
  if (fault) {
    assert.ok(samples.every(s => s.hdr && !s.accumulated));
    assert.equal(samples[0].fallback, 'no-history');
    assert.equal(samples[8].calls, 1);
    assert.equal(samples[11].fallback, null);
    assert.ok(samples[11].triangles > 1000);
  } else {
    assert.deepEqual(samples.map(s => s.accumulated), [1, 2, 3, 4, 5, 6, 7, 8, 8, 1, 2, 0]);
    assert.ok(samples.slice(1, 8).every(s => s.calls < samples[0].calls && s.triangles < samples[0].triangles));
    assert.equal(samples[8].calls, 1);
    assert.equal(samples[8].targetBytes - samples[11].targetBytes, 8 * 640 * 360);
    assert.ok(samples.every(s => s.targetBytes <= 16 * 1024 * 1024));
    assert.equal(samples[9].calls, samples[0].calls);
    assert.equal(samples[10].calls, samples[1].calls);
    assert.equal(samples[11].calls, samples[0].calls - 1);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
