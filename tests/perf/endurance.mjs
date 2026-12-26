import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

const rounds = Number(process.env.PERF_ROUNDS ?? 4);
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
  const history = [];
  for (let round = 0; round < rounds; round++) {
    const before = await court.evaluate(async canvas =>
      (await import('/src/perf/index.ts')).readPerformance(canvas)?.localServe?.count ?? 0);
    await page.keyboard.press('Space');
    const record = await court.evaluate(async (canvas, frames) => {
      const { readPerformance } = await import('/src/perf/index.ts');
      const { measureGame } = await import('/tests/perf/pressure.mjs');
      const g = await measureGame(canvas, frames, 'desktop');
      return {
        serves: readPerformance(canvas)?.localServe?.count ?? 0,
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
    const row = { round: round + 1, ...record, delivered: record.serves - before, frozen, ...await memory() };
    history.push(row);
    console.log(JSON.stringify(row));
  }
  console.log('Delivered', history.reduce((n, row) => n + row.delivered, 0), 'of', rounds);
  assert.deepEqual(errors, []);
  await cdp.detach();
} finally {
  await browser?.close();
  await server.close();
}
