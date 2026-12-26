// Optional. Measures the entire live Three.js frame plus a synchronous readback.
// This exercises raster load. The blocking fence makes these unsuitable FPS estimates.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const server = await createServer({ server: { host: '127.0.0.1', port: 5196 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: process.env.HARDWARE ? [] : ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text());
  });
  await page.goto(server.resolvedUrls.local[0] + 'tests/render/?studio&shot=broadside&render=high');
  await page.waitForSelector('canvas[data-report]');
  const report = await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').find(r => r.name.includes('/tests/render/fixture.ts')).name;
    const { profileFrame } = await import(url);
    const gl = document.querySelector('canvas').getContext('webgl2');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    const pixel = new Uint8Array(4);
    const results = {};
    // Reverse the second round to reduce order effects. Warm up each
    // allocation outside the timed region. Keep shadow work enabled.
    for (const [label, strength, scale] of [
      ['full', 0, 1], ['contact', .55, 1], ['scaled', .55, .8],
      ['scaled', .55, .8], ['contact', .55, 1], ['full', 0, 1],
    ]) {
      const settings = { occlusion: strength, resolutionScale: scale };
      const initial = profileFrame(settings);
      gl.readPixels(10, 10, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      const record = results[label] ??= { initial, ms: [] };
      for (let i = 0; i < 4; ++i) {
        const start = performance.now();
        const frame = profileFrame();
        gl.readPixels(10, 10, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
        record.ms.push(Math.round((performance.now() - start) * 10) / 10);
        if (!frame.hdr || frame.accumulated || frame.triangles < 1000) throw Error('Expected live HDR venue');
      }
    }
    return {
      device: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'unspecified',
      timer: Boolean(gl.getExtension('EXT_disjoint_timer_query_webgl2')),
      error: gl.getError(), results,
    };
  });
  console.log(report.device, 'GPU timer available', report.timer);
  assert.deepEqual(errors, []);
  assert.equal(report.error, 0);
  for (const [label, { initial, ms }] of Object.entries(report.results)) {
    const sorted = [...ms].sort((a, b) => a - b);
    const median = (sorted[3] + sorted[4]) / 2;
    console.log(label, initial.width, initial.height, initial.calls, initial.triangles, median, ms);
  }
} finally {
  await browser?.close();
  await server.close();
}
