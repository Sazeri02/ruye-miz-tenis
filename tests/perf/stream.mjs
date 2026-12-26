// Per-capture WebGL traffic, not a timing benchmark.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const width = Number(process.env.PERF_WIDTH ?? 640);
const height = Number(process.env.PERF_HEIGHT ?? 360);
const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME ?? '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  const court = page.locator('#app canvas[data-presented]');
  await court.waitFor({ timeout: 90000 });
  const measure = await court.evaluateHandle(async canvas => {
    const { beginStreamCapture, readLocalServe } = await import('/src/perf/index.ts');
    const next = () => new Promise(requestAnimationFrame);
    const gl = canvas.getContext('webgl2');
    const original = gl.bufferSubData;
    const texture = gl.texSubImage2D;
    const pad = {
      index: 0, mapping: 'standard', connected: true, id: 'Transfer profiling pad', timestamp: 0,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
      axes: [0, 0, 0, 0],
    };
    const pads = [pad];
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
    return async (mode) => {
      for (let i = 0; i < 4; ++i) await next();
      const before = readLocalServe(canvas)?.count ?? 0;
      let frames = 0;
      const observer = new MutationObserver(() => { frames++; });
      observer.observe(canvas, { attributeFilter: ['data-presented'] });
      const stop = beginStreamCapture(canvas, true);
      try {
        for (let i = 0; i < 120 && frames < 16; ++i) {
          // The host holds settled stills. These 16 paused submissions are
          // deliberate edit/diagnostic refreshes, separate from idle work.
          if (mode === 'paused') canvas.dispatchEvent(new Event('studio:request-frame'));
          if (mode === 'active' && (i === 0 || i === 2)) {
            const down = i === 0;
            pad.buttons[5] = { pressed: down, touched: down, value: Number(down) };
          }
          await next();
        }
        const rows = stop();
        return {
          mode, frames, restored: gl.bufferSubData === original && gl.texSubImage2D === texture,
          serves: (readLocalServe(canvas)?.count ?? 0) - before,
          bytes: rows.reduce((n, r) => n + r.bytes, 0),
          writes: rows.reduce((n, r) => n + r.writes, 0), rows,
        };
      } finally {
        stop();
        observer.disconnect();
      }
    };
  });
  for (const mode of ['ready', 'active', 'paused', 'resumed']) {
    if (mode === 'paused') {
      await page.keyboard.press('Escape');
      await page.getByRole('dialog', { name: 'Match paused' }).waitFor();
    }
    if (mode === 'resumed') {
      await page.keyboard.press('Escape');
      await page.getByRole('dialog', { name: 'Match paused' }).waitFor({ state: 'hidden' });
    }
    const result = await measure.evaluate((sample, mode) => sample(mode), mode);
    console.log(JSON.stringify(result));
    assert.equal(result.frames, 16);
    assert.ok(result.restored);
    for (const row of result.rows) {
      assert.ok(row.repeatedBytes + row.changedSpanBytes <= row.comparableBytes);
      assert.ok(row.comparableBytes <= row.bytes);
    }
    assert.equal(result.serves, mode === 'active' ? 1 : 0);
    if (mode === 'paused') assert.ok(!result.rows.some(r => r.source === 'characters/boneTexture'));
    else assert.ok(result.rows.some(r => r.source === 'characters/boneTexture'));
    if (mode === 'active') assert.ok(result.rows.some(r => r.source.startsWith('cloth/')));
    if (mode === 'paused' && process.env.PERF_CAPTURE)
      await page.screenshot({ path: process.env.PERF_CAPTURE });
  }
  await measure.dispose();
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
