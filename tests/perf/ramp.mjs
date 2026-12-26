// Measure the initial pixel load at the host submission boundary. The software
// renderer may be orders of magnitude slower than hardware. Compare like for like.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { measureKeyboardServe } from './serve.mjs';

const width = Number(process.env.PERF_WIDTH ?? 960);
const height = Number(process.env.PERF_HEIGHT ?? 540);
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
  await page.addInitScript(() => {
    const history = [];
    const observer = new MutationObserver(records => {
      for (const r of records) {
        const canvas = r.target;
        if (!(canvas instanceof HTMLCanvasElement) || !canvas.hasAttribute('data-presented')) continue;
        history.push({
          t: performance.now(), width: canvas.width, height: canvas.height, tick: Number(canvas.dataset.presented),
        });
        if (history.length === 24) observer.disconnect();
        break;
      }
    });
    observer.observe(document, { subtree: true, attributes: true, attributeFilter: ['data-presented'] });
    // Only installed by this Playwright page.
    window.perfLaunchSamples = history;
  });
  await page.goto(server.resolvedUrls.local[0]);
  const waitFor = length => page.waitForFunction(n => window.perfLaunchSamples.length >= n, length, { timeout: 90000 });
  await waitFor(10);
  if (process.env.PERF_SERVE === '1') await measureKeyboardServe(page);
  await waitFor(24);
  const rows = await page.evaluate(() => window.perfLaunchSamples);
  const transitions = rows.flatMap(({ width, height, t }, i) => {
    if (i && width === rows[i-1].width && height === rows[i-1].height) return [];
    return [{ submission: i + 1, width, height, sinceFirstMs: t - rows[0].t }];
  });
  const pixels = rows.reduce((n, r) => n + r.width * r.height, 0);
  const intervals = rows.slice(1).map((r, i) => r.t - rows[i].t).sort((a, b) => a - b);
  const device = await page.locator('#app canvas[data-presented]').evaluate(canvas => {
    const gl = canvas.getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
  });
  console.log({ browser: browser.version(), device, width, height, transitions, pixels,
    wallMs: rows.at(-1).t - rows[0].t, firstTick: rows[0].tick, lastTick: rows.at(-1).tick,
    median: intervals[11], p95: intervals[21] });
  assert.equal(rows.length, 24);
  assert.ok(rows.at(-1).tick > rows[0].tick && intervals[0] > 0 && pixels > 0);
  if (process.env.PERF_CAPTURE) await page.screenshot({ path: process.env.PERF_CAPTURE });
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
