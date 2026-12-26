// A slow-device regression. Use a standard pad sampled by the host so DevTools
// key delivery cannot expire before the CPU sees the serve. No engine writes.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME ?? '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.addInitScript(() => {
    // Timestamp-free standard pad. Drive the real controls from observed
    // submissions. This checks point boundaries, never input latency.
    const pad = {
      index: 0, id: 'Rally transition fixture', mapping: 'standard', timestamp: 0,
      axes: [0, 0, 0, 0], connected: true,
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
    };
    const pads = [pad];
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
    let submission = 0;
    let status;
    const samples = window.transitionSamples = [];
    const observer = new MutationObserver(records => {
      const canvas = records[0].target;
      if (!(canvas instanceof HTMLCanvasElement)) return;
      ++submission;
      if (submission === 1) {
        import('/src/perf/index.ts').then(m => { status = m.readPresentationStatus; });
      }
      if (submission === 10 || submission === 12) {
        const down = submission === 10;
        pad.buttons[5] = { pressed: down, touched: down, value: Number(down) };
      }
      if (status) samples.push({ tick: Number(canvas.dataset.presented), ...status(canvas) });
      if (submission >= 100) observer.disconnect();
    });
    observer.observe(document, { subtree: true, attributes: true, attributeFilter: ['data-presented'] });
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => {
    const rows = window.transitionSamples;
    return rows.length >= 80 || (rows.some(r => r.phase === 'rally') && rows.at(-1)?.phase !== 'rally');
  }, null, { timeout: 140000 });
  const rows = await page.evaluate(() => window.transitionSamples);
  const changes = rows.filter((r, i) => !i || ['phase', 'mapped', 'preferContacts', 'tier'].some(k => r[k] !== rows[i-1][k]));
  console.table(changes);
  const rally = rows.filter(r => r.phase === 'rally');
  assert.ok(rally.length > 0, 'Requires integrated near-side service and gamepad controls');
  assert.ok(rally.every(r => r.mapped === rally[0].mapped), 'Changed the depth pass mid-rally');
  if (process.env.PERF_REQUIRE_OVERLOAD === '1') {
    assert.ok(rally.some(r => r.preferContacts && r.mapped), 'Expected deferred contact request on a slow device');
    assert.ok(rows.some(r => r.tick > rally.at(-1).tick && !r.mapped), 'Expected fallback at the point boundary');
  }
  if (process.env.PERF_CAPTURE) await page.screenshot({ path: process.env.PERF_CAPTURE });
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
