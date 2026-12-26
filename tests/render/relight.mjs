import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 5252 } });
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
  await page.goto(server.resolvedUrls.local[0] + 'tests/render/?studio&detail=upper&render=high');
  await page.waitForSelector('canvas[data-report]');
  const frames = [];
  for (const mode of ['original', 'rotated', 'fresh']) {
    const result = await page.evaluate(async mode => {
      const url = performance.getEntriesByType('resource').find(r => r.name.includes('/tests/render/fixture.ts')).name;
      const { rotateProbe } = await import(url);
      const trace = rotateProbe(mode);
      const gl = document.querySelector('canvas').getContext('webgl2');
      const data = new Uint8Array(640 * 360 * 4);
      gl.readPixels(0, 0, 640, 360, gl.RGBA, gl.UNSIGNED_BYTE, data);
      if (gl.getError()) throw Error('WebGL error after probe update');
      const delta = frame => {
        let changed = 0;
        for (let i = 0; i < data.length; i += 4)
          if (frame[i] !== data[i] || frame[i+1] !== data[i+1] || frame[i+2] !== data[i+2]) changed++;
        return changed;
      };
      const changes = window.previousFrames ??= [];
      const differences = changes.map(delta);
      changes.push(data);
      return { mode, trace, differences };
    }, mode);
    frames.push(result);
    console.log(result);
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + mode + '.png' });
  }
  assert.ok(frames[2].differences[0] > 500);
  assert.equal(frames[2].differences[1], 0);
  assert.ok(frames.every(frame => frame.trace[0] === 1 && frame.trace[8] === 8));
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
