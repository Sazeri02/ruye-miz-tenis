// Run after npm run release. Samples the built game without importing application modules.
import { freshness } from './freshness.mjs';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import { existsSync } from 'node:fs';

const width = Number(process.env.PERF_WIDTH ?? 640);
const height = Number(process.env.PERF_HEIGHT ?? 360);
const samples = Number(process.env.PERF_SAMPLES ?? 120);
assert.ok(Number.isInteger(samples) && samples >= 10 && samples <= 600);
const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  browser = await chromium.launch({
    executablePath: process.env.CHROME ?? process.env.CHROMIUM ?? '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const wasm = [];
  page.on('response', response => {
    if (new URL(response.url()).pathname.endsWith('.wasm')) wasm.push(response.status());
  });
  const response = await page.goto(server.resolvedUrls.local[0], { waitUntil: 'domcontentloaded' });
  assert.ok(response.ok());
  await page.waitForFunction(() => document.querySelector('#app')?.childNodes.length);
  if (!existsSync('src/app/engine.ts')) {
    // Only the initial seed is permitted to omit the court.
    assert.match(await page.locator('#app').innerText(), /Three r\d+.*240 Hz/);
    console.log('Toolchain seed loaded. No release pacing claim without the runtime host.');
  } else {
    const selector = '#app canvas[data-tick]';
    await page.waitForSelector(selector);
    const { timeline, ...result } = await page.locator(selector).evaluate(async (canvas, samples) => {
      const firstObservedMs = performance.now();
      const gl = canvas.getContext('webgl2');
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const device = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
      const intervals = new Float64Array(samples);
      // Bounded scratch storage. Transfer only after the timed window ends.
      const timeline = new Float64Array(3 * (samples + 1));
      const next = () => new Promise(requestAnimationFrame);
      for (let i = 0; i < Math.min(30, samples); i++) await next();
      let last = await next();
      const start = last;
      let previous = performance.now();
      const firstTick = Number(canvas.dataset.tick);
      // The paced host publishes the latest submitted tick independently of updates.
      // Equal tick values can also occur above the simulation refresh rate.
      let marker = canvas.dataset.presented;
      timeline[0] = previous;
      timeline[1] = firstTick;
      timeline[2] = Number(marker);
      let changed = 0;
      const submissions = new Float64Array(samples);
      let previousSubmit = NaN;
      for (let i = 0; i < samples; i++) {
        last = await next();
        const now = performance.now();
        intervals[i] = now - previous;
        previous = now;
        const offset = (i + 1) * 3;
        timeline[offset] = now;
        timeline[offset + 1] = Number(canvas.dataset.tick);
        timeline[offset + 2] = Number(canvas.dataset.presented);
        if (canvas.dataset.presented !== marker) {
          marker = canvas.dataset.presented;
          if (changed > 0) submissions[changed - 1] = now - previousSubmit;
          changed++;
          previousSubmit = now;
        }
        if (document.hidden || gl.isContextLost() || canvas.dataset.paused === 'true')
          throw Error('Discontinuous session');
      }
      const lastTick = Number(canvas.dataset.tick);
      intervals.sort();
      const submitted = submissions.subarray(0, Math.max(changed - 1, 0)).sort();
      const rank = p => intervals[Math.ceil(samples * p) - 1];
      const resources = performance.getEntriesByType('resource');
      const bytes = suffix => resources.filter(r => new URL(r.name).pathname.endsWith(suffix))
        .reduce((n, r) => n + r.decodedBodySize, 0);
      return {
        device, buffer: [gl.drawingBufferWidth, gl.drawingBufferHeight], firstObservedMs,
        firstTick, lastTick, wallMs: last - start, samples,
        timeline: Array.from(timeline), distinctSubmittedTicks: changed,
        changedTickP95Ms: changed > 1 ? submitted[Math.ceil((changed - 1) * 0.95) - 1] : null,
        p50Ms: rank(0.5), p95Ms: rank(0.95), p99Ms: rank(0.99), maxMs: rank(1),
        loadedBytes: { scripts: bytes('.js') + bytes('.mjs'), wasm: bytes('.wasm') },
      };
    }, samples);
    const tracker = freshness();
    for (let i = 0; i < timeline.length; i += 3)
      tracker.sample(timeline[i], timeline[i + 1], timeline[i + 2]);
    const frames = tracker.report();
    console.log(JSON.stringify({ browser: browser.version(), width, height, ...result, frames }, null, 2));
    assert.equal(frames.changes, result.distinctSubmittedTicks);
    assert.ok(frames.changes > 0, 'Simulation progressed without submitting a new picture');
    if (process.env.PERF_GATE === '1') {
      const target = process.env.PERF_TARGET ?? (width < 768 ? 'mobile' : 'desktop');
      assert.ok(target === 'desktop' || target === 'mobile');
      const fps = target === 'desktop' ? 60 : 30;
      assert.ok(frames.maxAgeMs <= 3000 / fps, 'Submission stalled for over three target periods');
      assert.ok(Number.isFinite(result.changedTickP95Ms) && result.changedTickP95Ms <= 1100 / fps,
        'Submitted tick cadence exceeded the target');
    }
    assert.ok(result.lastTick > result.firstTick && result.wallMs > 0);
    assert.ok(result.loadedBytes.scripts > 0 && result.loadedBytes.wasm > 0);
    assert.ok(wasm.length && wasm.every(status => status === 200));
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
