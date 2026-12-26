// Attribute only full-screen work. Scene and shadow passes are owned by the host.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 641, height: 361 } });
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text());
  });
  const view = process.env.PORTRAIT ? 'detail=upper' : 'shot=broadside';
  await page.goto(server.resolvedUrls.local[0] + 'tests/render/?studio&render=high&' + view);
  await page.waitForSelector('canvas[data-report]');
  let noGlare;
  for (const glare of [0, .045]) {
    const info = await page.evaluate(async glare => {
      const url = performance.getEntriesByType('resource').find(r => r.name.includes('/tests/render/fixture.ts')).name;
      const { profileFrame } = await import(url);
      profileFrame({ glare });
      const gl = document.querySelector('canvas').getContext('webgl2');
      const clear = gl.clear;
      let clears = 0;
      gl.clear = function(mask) {
        if (mask & gl.COLOR_BUFFER_BIT) clears++;
        return clear.call(this, mask);
      };
      try {
        const report = profileFrame();
        return { clears, error: gl.getError(), ...report };
      } finally {
        gl.clear = clear;
      }
    }, glare);
    console.log(glare, info);
    if (!glare) noGlare = info;
    else {
      assert.equal(info.clears, noGlare.clears, 'Glare should overwrite every pixel without clearing');
      assert.equal(info.calls, noGlare.calls + 3);
      assert.equal(info.triangles, noGlare.triangles + 3);
    }
    if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + glare + '.png' });
    assert.equal(info.error, 0);
    assert.ok(info.hdr && info.triangles > 1000);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
