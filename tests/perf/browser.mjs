// Run from repository root with playwright-core available to Node.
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
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForFunction(() => document.querySelector('#app')?.childNodes.length);
  console.log('Entry:', (await page.locator('#app').textContent())?.slice(0, 120));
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
