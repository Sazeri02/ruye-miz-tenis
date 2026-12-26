// Separate from timed windows. No driver queries or modifications to draw state.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const width = Number(process.env.PERF_WIDTH ?? 960);
const height = Number(process.env.PERF_HEIGHT ?? 540);
const warmup = Number(process.env.PERF_WARMUP ?? 8);
assert.ok(Number.isInteger(warmup) && warmup >= 0 && warmup <= 120);
const tier = process.env.PERF_RENDER;
if (tier) assert.ok(['low', 'medium', 'high'].includes(tier));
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
  await page.goto(server.resolvedUrls.local[0] + (tier ? '?render=' + tier : ''));
  const court = page.locator('#app canvas[data-presented]');
  await court.waitFor({ timeout: 60000 });
  const evidence = await court.evaluate(async (canvas, warmup) => {
    const { beginPassCapture } = await import('/src/perf/index.ts');
    const gl = canvas.getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const device = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
    const next = () => new Promise(requestAnimationFrame);
    for (let i = 0; i < warmup; ++i) await next();
    let marker = canvas.dataset.presented;
    let frames = 0;
    const stop = beginPassCapture(canvas);
    try {
      for (let i = 0; i < 120 && frames < 5; i++) {
        await next();
        if (marker !== canvas.dataset.presented) {
          frames++;
          marker = canvas.dataset.presented;
        }
      }
      return { device, buffer: [canvas.width, canvas.height], frames, rows: stop() };
    } finally { stop(); }
  }, warmup);
  assert.equal(evidence.frames, 5);
  assert.ok(evidence.rows?.some(row => row.pass === 'scene' && row.calls > 0));
  assert.deepEqual(errors, []);
  if (process.env.PERF_CAPTURE) await page.screenshot({ path: process.env.PERF_CAPTURE });
  console.log(JSON.stringify({ width, height, tier: tier ?? 'default', ...evidence }));
} finally {
  await browser?.close();
  await server.close();
}
