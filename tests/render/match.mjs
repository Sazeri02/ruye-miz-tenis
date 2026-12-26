// Run after npm run release in an integration checkout with the match UI.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 5199 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', m => {
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text());
  });
  await page.goto(server.resolvedUrls.local[0] + '?render=high');
  await page.waitForSelector('canvas[data-tick]');
  // Access the same module instance as the running application, including
  // any Vite query suffix. Do not expose renderer objects from production.
  await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').find(r => r.name.includes('/src/render/index.ts')).name;
    const { readRenderStats } = await import(url);
    const canvas = document.querySelector('canvas[data-tick]');
    window.sampleCourt = () => ({
      tick: Number(canvas.dataset.tick), paused: canvas.dataset.paused,
      presenter: canvas.dataset.presenter, ...readRenderStats(canvas),
    });
  });
  const live = await page.evaluate(() => window.sampleCourt());
  assert.equal(live.presenter, 'render');
  assert.ok(live.calls > 4 && live.triangles > 100);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Match paused' }).waitFor();
  const paused = await page.evaluate(() => window.sampleCourt());
  if (live.hdr) {
    await page.waitForFunction(() => {
      const frame = window.sampleCourt();
      return frame.accumulated === 8 && frame.calls === 1;
    });
  }
  const settled = await page.evaluate(() => window.sampleCourt());
  assert.equal(settled.tick, paused.tick);
  assert.equal(settled.paused, 'true');
  if (live.hdr) assert.equal(settled.targetBytes - live.targetBytes, 16 * live.width * live.height);
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'paused.png' });
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.waitForFunction(tick => {
    const frame = window.sampleCourt();
    return frame.tick > tick && frame.accumulated === 0 && frame.calls > 4;
  }, settled.tick);
  const resumed = await page.evaluate(() => window.sampleCourt());
  assert.equal(resumed.paused, 'false');
  assert.equal(resumed.targetBytes, live.targetBytes);
  assert.deepEqual(errors, []);
  console.log({ live, settled, resumed });
} finally {
  await browser?.close();
  await server.close();
}
