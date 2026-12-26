import { attribution } from './attribution.mjs';
// Run on the Vite game route. The duration samples include waiting inside
// native calls. No source transformations or game state writes are needed.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const width = Number(process.env.PERF_WIDTH ?? 640);
const height = Number(process.env.PERF_HEIGHT ?? 360);
const samples = Number(process.env.PERF_SAMPLES ?? 36);
const tier = process.env.PERF_RENDER ?? '';
assert.ok(['', 'low', 'medium', 'high'].includes(tier));
assert.ok(Number.isInteger(samples) && samples >= 12 && samples <= 240);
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
  await court.waitFor({ timeout: 90000 });
  const trial = await court.evaluateHandle(async canvas => {
    const { beginCaptureWindow, readPerformance } = await import('/src/perf/index.ts');
    const gl = canvas.getContext('webgl2');
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const device = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
    const next = () => new Promise(requestAnimationFrame);
    const pad = {
      index: 0, mapping: 'standard', connected: true, id: 'Frame profiling pad',
      buttons: Array.from({ length: 17 }, () => ({ pressed: false, touched: false, value: 0 })),
      axes: [0, 0, 0, 0], timestamp: 0,
    };
    const pads = [pad];
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
    for (let i = 0; i < 8; i++) await next();
    return async frames => {
      const started = performance.now();
      console.profile('Studio gameplay');
      // Starting Chromium's profiler can stall for a complete frame. Exclude
      // both that event and the first post-start submission.
      await next();
      await next();
      const initial = readPerformance(canvas)?.localServe?.count ?? 0;
      const first = Number(canvas.dataset.tick);
      const finish = beginCaptureWindow(canvas, widthTarget(), frames);
      function widthTarget() { return canvas.clientWidth < 768 ? 'mobile' : 'desktop'; }
      const t = performance.now();
      for (let i = 0; i < frames; i++) {
        if (i === 0 || i === 2) {
          const down = i === 0;
          pad.buttons[5] = { pressed: down, touched: down, value: Number(down) };
        }
        await next();
      }
      const elapsed = performance.now() - t;
      console.profileEnd('Studio gameplay');
      const overhead = { start: t - started, end: performance.now() - t - elapsed };
      const r = finish();
      const current = readPerformance(canvas);
      delete navigator.getGamepads;
      return {
        device, buffer: [canvas.width, canvas.height], tier: current.recommendedTier, elapsed,
        overhead, frames, first, last: Number(canvas.dataset.tick), serves: (current.localServe?.count ?? 0) - initial,
        submitted: r.calls?.count, calls: r.calls?.p95, triangles: r.triangles?.p95,
        p95: r.submittedIntervalMs?.p95, simulation: r.simulationMs?.p95,
      };
    };
  });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
  let deadline;
  const finished = new Promise((resolve, reject) => {
    deadline = setTimeout(() => reject(Error('Missing Chromium profile')), 180000);
    cdp.on('Profiler.consoleProfileFinished', event => {
      if (event.title === 'Studio gameplay') {
        clearTimeout(deadline);
        resolve(event.profile);
      }
    });
  });
  const [run, profile] = await Promise.all([
    trial.evaluate((start, n) => start(n), samples), finished,
  ]).finally(() => clearTimeout(deadline));
  await cdp.detach();
  await trial.dispose();
  const cpu = attribution(profile, samples, run.elapsed, run.overhead.start);
  console.log(JSON.stringify({ width, height, profile: tier || 'auto', ...run, ...cpu }));
  assert.ok(Math.abs(cpu.boundaryErrorMs) <= Math.max(20, run.elapsed * 0.02), 'CPU and frame windows differ');
  if (process.env.PERF_CAPTURE) await page.screenshot({ path: process.env.PERF_CAPTURE });
  assert.ok(run.last > run.first && run.serves === 1 && run.submitted > 0);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
