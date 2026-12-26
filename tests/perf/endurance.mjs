import { summarize } from './summarize.mjs';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { createTestPad } from './pad.mjs';
import assert from 'node:assert/strict';

const rounds = Number(process.env.PERF_ROUNDS ?? 8);
const warmup = Number(process.env.PERF_WARMUP ?? Math.min(2, rounds - 2));
assert.ok(Number.isSafeInteger(warmup) && warmup >= 0 && warmup <= rounds - 2);
const samples = Number(process.env.PERF_SAMPLES ?? 120);
assert.ok(Number.isSafeInteger(rounds) && rounds >= 2 && rounds <= 50);
assert.ok(Number.isSafeInteger(samples) && samples >= 30 && samples <= 600);
for (const path of ['src/app/engine.ts', 'src/ui/index.ts', 'src/controls/index.ts',
  'native/engine/src', 'native/match', 'src/characters/index.ts', 'public/wasm/studio.wasm']) {
  if (!existsSync(path)) throw Error('Endurance requires integrated UI, controls, engine and match plus npm run release. Missing ' + path);
}
const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME ?? '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader', '--enable-precise-memory-info'],
  });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(server.resolvedUrls.local[0]);
  const court = page.locator('#app canvas[data-tick]');
  await court.waitFor();
  const cdp = await page.context().newCDPSession(page);
  const menu = page.getByRole('dialog', { name: 'Match paused' });
  const readTick = () => court.evaluate(c => Number(c.dataset.tick));
  async function memory() {
    await cdp.send('HeapProfiler.collectGarbage');
    const { nodes, jsEventListeners } = await cdp.send('Memory.getDOMCounters');
    const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage');
    return { nodes, jsEventListeners, usedSize, backingStorageSize };
  }
  // Observe actual submitted work outside the timed input and frame windows.
  async function paletteWrites(paused) {
    return court.evaluate(async (canvas, expectedPause) => {
      const { beginStreamCapture } = await import('/src/perf/index.ts');
      const next = () => new Promise((resolve, reject) => {
        const observer = new MutationObserver(() => {
          clearTimeout(timer);
          observer.disconnect();
          if ((canvas.dataset.paused === 'true') !== expectedPause) reject(Error('Unexpected pause transition'));
          else resolve();
        });
        const timer = setTimeout(() => {
          observer.disconnect();
          reject(Error('No submitted palette sample'));
        }, 10000);
        observer.observe(canvas, { attributeFilter: ['data-presented'] });
        if (expectedPause) canvas.dispatchEvent(new Event('studio:request-frame'));
      });
      await next();
      await next();
      const stop = beginStreamCapture(canvas);
      try {
        await next();
        await next();
        return stop().filter(row => row.source === 'characters/boneTexture').reduce((n, r) => n + r.writes, 0);
      } finally { stop(); }
    }, paused);
  }
  const pad = await createTestPad(page);
  const history = [];
  for (let round = 0; round < rounds; round++) {
    const before = await court.evaluate(async canvas =>
      (await import('/src/perf/index.ts')).readLocalServe(canvas)?.count ?? 0);
    const watch = await court.evaluateHandle(async canvas =>
      (await import('/tests/perf/submission.mjs')).observeServe(canvas));
    const device = round % 2 ? 'synthetic gamepad' : 'keyboard';
    let released;
    if (round % 2) released = await pad.evaluate(p => p.serve());
    else {
      const key = await page.evaluateHandle(() => {
        let released;
        const onKey = event => {
          if (event.isTrusted && event.code === 'Space') released = event.timeStamp;
        };
        window.addEventListener('keyup', onKey, true);
        return () => { window.removeEventListener('keyup', onKey, true); return released; };
      });
      await page.keyboard.press('Space');
      released = await key.evaluate(read => read());
      await key.dispose();
    }
    assert.ok(Number.isFinite(released), 'Input was not released');
    const submission = await watch.evaluate(async w => {
      try { return await w.result(); }
      finally { w.dispose(); }
    });
    await watch.dispose();
    const record = await court.evaluate(async (canvas, frames) => {
      const { readLocalServe, readPerformance } = await import('/src/perf/index.ts');
      const { measureGame } = await import('/tests/perf/pressure.mjs');
      const g = await measureGame(canvas, frames, readPerformance(canvas).target);
      return {
        serves: readLocalServe(canvas)?.count ?? 0,
        servedAt: readLocalServe(canvas)?.timestampMs,
        buffer: g.buffer, submitted: g.calls?.count, p95: g.submitted?.p95,
        maxBatch: g.maxBatch, missing: g.progress?.minMissing, longTasks: g.longTasks?.count,
        meshes: g.resources.meshes, bytes: g.resources.bytes, textures: g.textures?.max,
      };
    }, samples);
    await page.keyboard.press('Escape');
    await menu.waitFor();
    const frozen = await readTick();
    const pausedWrites = await paletteWrites(true);
    assert.equal(pausedWrites, 0, 'Stopped skeleton changed across submitted pause frames');
    // Exercise paused resize and a gamepad release that must never enter a subsequent match.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.querySelector('#app canvas[data-tick]')?.clientWidth === 390);
    await pad.evaluate(p => p.serve());
    await page.setViewportSize({ width: 640, height: 360 });
    await page.waitForFunction(() => document.querySelector('#app canvas[data-tick]')?.clientWidth === 640);
    assert.equal(await readTick(), frozen);
    await menu.getByRole('button', { name: 'Restart match' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Restart match' }).click();
    await page.waitForFunction(tick => {
      const c = document.querySelector('#app canvas[data-tick]');
      const now = Number(c.dataset.tick);
      return c.dataset.paused !== 'true' && now > 0 && now < tick;
    }, frozen);
    const reset = await court.evaluate(async canvas => {
      const { readLocalServe } = await import('/src/perf/index.ts');
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
      return {
        count: readLocalServe(canvas)?.count ?? 0,
        width: canvas.width, height: canvas.height,
      };
    });
    assert.equal(reset.count, record.serves, 'Unexpected serve after paused gamepad input');
    assert.deepEqual([reset.width, reset.height], record.buffer, 'Drawing buffer failed to recover after resize');
    const resumedWrites = await paletteWrites(false);
    assert.ok(resumedWrites > 0, 'A retained palette survived match restart');
    const latencyMs = record.serves > before ? record.servedAt - released : null;
    const row = {
      round: round + 1, device, latencyMs, ...record, delivered: record.serves - before,
      submissionMs: submission ? submission.submittedAt - released : null,
      engineToSubmissionMs: submission?.engineToSubmissionMs ?? null,
      extraTicks: submission ? submission.submittedTick - submission.event.tick : null,
      frozen, pausedWrites, resumedWrites, ...await memory(),
    };
    history.push(row);
    console.log(JSON.stringify(row));
  }
  const report = summarize(history, warmup);
  console.log(JSON.stringify(report));
  for (const [device, result] of Object.entries(report.inputs)) {
    assert.equal(result.misses, 0, device + ' missed a release');
    assert.equal(result.duplicates, 0, device + ' produced a duplicate');
    assert.ok(Number.isFinite(result.maxMs) && result.maxMs >= 0, 'Missing or invalid release time');
  }
  for (const [device, result] of Object.entries(report.submissions)) {
    assert.equal(result.invalid, 0, device + ' missing or inconsistent submitted serve');
  }
  assert.deepEqual(errors, []);
  await pad.evaluate(p => p.dispose());
  await pad.dispose();
  await cdp.detach();
} finally {
  await browser?.close();
  await server.close();
}
