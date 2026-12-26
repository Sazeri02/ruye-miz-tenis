import { summarize } from './summarize.mjs';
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
  const pad = await createTestPad(page);
  const history = [];
  for (let round = 0; round < rounds; round++) {
    const before = await court.evaluate(async canvas =>
      (await import('/src/perf/index.ts')).readPerformance(canvas)?.localServe?.count ?? 0);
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
    const record = await court.evaluate(async (canvas, frames) => {
      const { readPerformance } = await import('/src/perf/index.ts');
      const { measureGame } = await import('/tests/perf/pressure.mjs');
      const g = await measureGame(canvas, frames, 'desktop');
      return {
        serves: readPerformance(canvas)?.localServe?.count ?? 0,
        servedAt: readPerformance(canvas)?.localServe?.timestampMs,
        buffer: g.buffer, submitted: g.calls?.count, p95: g.submitted?.p95,
        maxBatch: g.maxBatch, missing: g.progress?.minMissing, longTasks: g.longTasks?.count,
        meshes: g.resources.meshes, bytes: g.resources.bytes, textures: g.textures?.max,
      };
    }, samples);
    await page.keyboard.press('Escape');
    await menu.waitFor();
    const frozen = await readTick();
    await court.evaluate(async () => {
      for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
    });
    assert.equal(await readTick(), frozen);
    await menu.getByRole('button', { name: 'Restart match' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Restart match' }).click();
    await page.waitForFunction(tick => {
      const c = document.querySelector('#app canvas[data-tick]');
      const now = Number(c.dataset.tick);
      return c.dataset.paused !== 'true' && now > 0 && now < tick;
    }, frozen);
    const latencyMs = record.serves > before ? record.servedAt - released : null;
    const row = { round: round + 1, device, latencyMs, ...record, delivered: record.serves - before, frozen, ...await memory() };
    history.push(row);
    console.log(JSON.stringify(row));
  }
  const report = summarize(history, warmup);
  console.log(JSON.stringify(report));
  for (const [device, result] of Object.entries(report.inputs)) {
    assert.equal(result.misses, 0, device + ' missed a release');
    assert.equal(result.duplicates, 0, device + ' produced a duplicate');
  }
  assert.deepEqual(errors, []);
  await pad.evaluate(p => p.dispose());
  await pad.dispose();
  await cdp.detach();
} finally {
  await browser?.close();
  await server.close();
}
