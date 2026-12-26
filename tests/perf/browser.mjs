// Run from repository root with playwright-core available to Node.
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROMIUM ?? '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => document.querySelector('#app')?.childNodes.length);
  console.log('Entry:', (await page.locator('#app').textContent())?.slice(0, 120));
  if (existsSync('src/app/engine.ts')) {
    await page.waitForSelector('#app canvas[data-tick]');
    const game = await page.evaluate(async () => {
      const { readPerformance } = await import('/src/perf/index.ts');
      const canvas = document.querySelector('#app canvas[data-tick]');
      const first = Number(canvas.dataset.tick);
      for (let i = 0; i < 60; i++) await new Promise(requestAnimationFrame);
      const capture = readPerformance(canvas);
      if (!capture?.intervalMs || !capture.calls) throw Error('Missing active studio capture');
      return { first, last: Number(canvas.dataset.tick), interval: capture.intervalMs, calls: capture.calls };
    });
    console.log('Studio', game);
    assert.ok(game.last > game.first && game.interval.count >= 59);
    const replay = await page.evaluate(async () => {
      const { loadEngine } = await import('/src/app/engine.ts');
      const { measureReplay } = await import('/tests/perf/replay.ts');
      return measureReplay(await loadEngine());
    });
    console.log('Replay', replay);
    assert.equal(replay.simulationMs.count, 600);
    assert.equal(replay.ticks, 2400);
  } else {
    console.log('Engine adapter absent on this base. Studio gameplay and replay unverified.');
  }
  const result = await page.evaluate(async () => {
    const { measureFixture } = await import('/tests/perf/fixture.mjs');
    return measureFixture();
  });
  console.log(JSON.stringify({ chromium: browser.version(), ...result }, null, 2));
  assert.equal(result.report.intervalMs.count, 119);
  assert.equal(result.report.cpuMs.count, 120);
  if (result.gpu.supported) {
    const { pending, skipped, invalidated } = result.gpu;
    assert.equal((result.report.gpuMs?.count ?? 0) + pending + skipped + invalidated, 120);
  } else {
    assert.equal(result.report.gpuMs, null);
  }
  assert.equal(result.report.calls.mean, 2);
  assert.equal(result.report.geometries.max, 2);
  assert.equal(await page.locator('body > canvas').count(), 0);
  const scaling = await page.evaluate(async () => (await import("/tests/perf/fixture.mjs")).verifyScaling());
  console.table(scaling);
  for (const row of scaling) {
    const limits = { economy: 518400, balanced: 1440000, high: 3686400 };
    assert.ok(row.pixels > 0 && row.pixels <= Math.min(row.native, limits[row.tier]));
  }
  const batches = await page.evaluate(async () => (await import("/tests/perf/fixture.mjs")).compareBatches());
  console.table(batches);
  assert.deepEqual(batches.map(r => r.calls), [256, 4]);
  assert.ok(batches.every(r => r.triangles === 3072 && r.count === 40));
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
