import { checkDeferredServe } from './fence.mjs';
// Run from repository root with playwright-core available to Node.
import { measureKeyboardServe } from './serve.mjs';
import { existsSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

// Optional, test-server-only isolation for high-resolution timing. No app headers change.
const isolated = process.env.PERF_ISOLATED === '1';
const headers = isolated ? {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
} : undefined;
const server = await createServer({ server: { host: '127.0.0.1', port: 0, headers } });
let browser;
try {
  const requireRally = process.env.REQUIRE_RALLY === '1';
  const gate = process.env.PERF_GATE === '1';
  const target = process.env.PERF_TARGET ?? 'desktop';
  assert.ok(['desktop', 'mobile'].includes(target), 'Unknown PERF_TARGET');
  let verdict;
  const held = Number(process.env.PERF_HELD_POLLS ?? 0);
  const keyboardServe = process.env.PERF_SERVE === '1' || held !== 0;
  const adapter = existsSync('src/app/engine.ts');
  if ((gate || keyboardServe || requireRally) && !adapter) throw Error('Studio check requested without app engine adapter');
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME ?? process.env.CHROMIUM ?? '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader', '--enable-precise-memory-info'],
  });
  const width = Number(process.env.PERF_WIDTH ?? 640);
  const height = Number(process.env.PERF_HEIGHT ?? 360);
  const samples = Number(process.env.PERF_SAMPLES ?? 120);
  assert.ok(Number.isInteger(samples) && samples >= 10 && samples <= 600);
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  const tier = process.env.PERF_RENDER;
  if (tier) assert.ok(['low', 'medium', 'high'].includes(tier));
  await page.goto(server.resolvedUrls.local[0] + (tier ? '?render=' + tier : ''));
  await page.waitForFunction(() => document.querySelector('#app')?.childNodes.length);
  console.log('Entry:', (await page.locator('#app').textContent())?.slice(0, 120));
  if (adapter) {
    await page.waitForSelector('#app canvas[data-tick]', { timeout: 60000 });
    const game = await page.evaluate(async ({ samples, target }) => {
      const { measureGame } = await import('/tests/perf/pressure.mjs');
      return measureGame(document.querySelector('#app canvas[data-tick]'), samples, target);
    }, { samples, target });
    verdict = game.verdict;
    console.log('Studio', JSON.stringify(game, null, 2));
    assert.ok(game.resources?.bytes > 0);
    assert.ok(game.calls?.count > 0 && game.calls.count <= samples);
    assert.equal(game.submitted?.count ?? 0, game.calls.count - 1);
    assert.ok(game.simulation?.count <= samples);
    assert.equal(game.progress?.observed, game.last - game.first);
    if (held !== 0) await checkDeferredServe(page, held);
    else if (keyboardServe) await measureKeyboardServe(page);
    assert.ok(game.last > game.first && game.steady.count === samples && game.simulation?.count > 0);
  } else {
    console.log('Engine adapter absent on this base. Studio gameplay and replay unverified.');
  }
  // Unload the game before replay and control runs so its render loop cannot skew them.
  await page.goto(new URL('tests/perf/control.html', server.resolvedUrls.local[0]).href);
  const clock = await page.evaluate(() => {
    let previous = performance.now();
    let min = Infinity;
    for (let i = 0; i < 8192; i++) {
      const now = performance.now();
      if (now > previous) min = Math.min(min, now - previous);
      previous = now;
    }
    return {
      isolated: crossOriginIsolated, observedMinUs: Number.isFinite(min) ? min * 1000 : null,
      logicalCores: navigator.hardwareConcurrency,
    };
  });
  console.log('Clock', clock);
  if (isolated) assert.equal(clock.isolated, true);
  if (adapter) {
    const replay = await page.evaluate(async () => {
      const { loadEngine } = await import('/src/app/engine.ts');
      const { measureReplay } = await import('/tests/perf/replay.ts');
      return measureReplay(await loadEngine());
    });
    console.log('Replay', replay);
    assert.equal(replay.simulationMs.count, 600);
    assert.equal(replay.ticks, 2400);
    assert.equal(replay.throughput.ticks, 57600);
    if (requireRally) assert.ok(replay.coveredRally, 'Expected serve, paddle and table coverage');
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
  if (existsSync('src/render/index.ts')) {
    const readings = await page.evaluate(async () => {
      const { createModule } = await import('/src/render/index.ts');
      const { verifyPresenter } = await import('/tests/perf/fixture.mjs');
      return verifyPresenter(createModule);
    });
    console.table(readings);
    assert.deepEqual(readings.map(r => r.width), [1280, 1280, 768, 1280, 1280]);
    assert.deepEqual(readings.map(r => r.height), [720, 720, 432, 720, 720]);
    assert.ok(readings.every(r => r.exposure === readings[0].exposure && r.aspect === 16 / 9 &&
      r.error === 0 && r.calls > 0 && r.triangles >= 12));
  }
  const alternate = await page.evaluate(async () => (await import("/tests/perf/fixture.mjs")).alternateDraws());
  console.log("Alternating draws", alternate);
  assert.deepEqual(alternate, { callbacks: 20, intervals: 9, renders: 10 });
  const cdp = await page.context().newCDPSession(page);
  const control = await page.evaluateHandle(async () =>
    (await import('/tests/perf/pressure.mjs')).lifecycleControl());
  await control.evaluate(c => c.cycle(10));
  async function retained() {
    // Diagnostic collection only outside timed spans.
    await cdp.send('HeapProfiler.collectGarbage');
    const { jsEventListeners } = await cdp.send('Memory.getDOMCounters');
    const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage');
    return { jsEventListeners, usedSize, backingStorageSize };
  }
  const before = await retained();
  assert.equal(await control.evaluate(c => c.cycle(200)), 600);
  const after = await retained();
  console.log('Lifecycle', { before, after });
  assert.ok(after.jsEventListeners <= before.jsEventListeners);
  await control.evaluate(c => c.dispose());
  await control.dispose();
  await cdp.detach();
  assert.deepEqual(errors, []);
  if (gate) assert.equal(verdict.status, 'within-measured-budgets', JSON.stringify(verdict));
} finally {
  await browser?.close();
  await server.close();
}
