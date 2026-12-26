// Cross-department calibration. Run after installing the arena, athlete and lighting modules.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 5214 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text());
  });
  await page.goto(server.resolvedUrls.local[0] + 'tests/render/?studio&shot=broadside&render=high');
  await page.waitForSelector('canvas[data-report]', { timeout: 90000 });
  const rows = [];
  for (let phase = 0; phase < 12; ++phase) {
    const row = await page.evaluate(async phase => {
      const url = performance.getEntriesByType('resource').find(r => r.name.includes('/tests/render/fixture.ts')).name;
      const { motionFrame } = await import(url);
      const canvas = document.querySelector('canvas');
      const gl = canvas.getContext('webgl2');
      function capture(mode) {
        const frame = motionFrame(phase, mode);
        if (frame.width !== 640 || frame.height !== 360 || !frame.hdr) throw Error('Expected native-size HDR fixture');
        if (frame.accumulated !== (mode === 'reference' ? 8 : 0)) throw Error('Stale history or incomplete reference');
        const pixels = new Uint8Array(640 * 360 * 4);
        gl.readPixels(0, 0, 640, 360, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        if (gl.getError()) throw Error('Failed to read the WebGL frame');
        return {
          ...frame,
          luma(x, y) {
            const i = ((359 - y) * 640 + x) * 4;
            return .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2];
          },
        };
      }
      const raw = capture('raw'), ref = capture('reference'), live = capture('live');
      const measure = sample => {
        function patch(left, top, width, height) {
          let sum = 0, peak = 0;
          for (let y = top; y < top + height; ++y) {
            for (let x = left; x < left + width; ++x) {
              const value = sample.luma(x, y);
              sum += (value - ref.luma(x, y)) ** 2;
              peak = Math.max(peak, value);
            }
          }
          return { rms: Math.sqrt(sum / (width * height)), peak };
        }
        const ball = patch(Math.round(ref.x) - 4, Math.round(ref.y) - 4, 9, 9);
        return {
          ball: ball.rms, peak: ball.peak, court: patch(211, 168, 219, 91).rms,
          player: patch(133, 130, 91, 151).rms, border: patch(225, 181, 183, 14).rms,
          line: patch(333, 210, 60, 11).rms,
        };
      };
      return { raw: measure(raw), live: measure(live), calls: live.calls, rawCalls: raw.calls };
    }, phase);
    if (process.env.CAPTURE && phase % 6 === 0)
      await page.screenshot({ path: process.env.CAPTURE + 'phase-' + phase + '.png' });
    assert.equal(row.calls, row.rawCalls);
    rows.push(row);
  }
  const mean = (mode, metric) => rows.reduce((sum, row) => sum + row[mode][metric], 0) / rows.length;
  const results = Object.keys(rows[0].live).map(metric => ({ metric, raw: mean('raw', metric), live: mean('live', metric) }));
  console.table(results);
  for (const { metric, live, raw } of results) {
    if (metric === 'peak') assert.ok(live >= .98 * raw && live > 200);
    else assert.ok(live < raw, 'Expected lower live luminance RMS in ' + metric);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
