// Run after npm run release in an integration checkout with the match UI.
import assert from 'node:assert/strict';
import { rejectColorOnce } from './reject-color.mjs';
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
  const odd = process.env.ODD ? 1 : 0;
  const page = await browser.newPage({ viewport: { width: 640 + odd, height: 360 + odd } });
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', m => {
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text());
  });
  const fault = Boolean(process.env.REJECT_HISTORY);
  const glare = Boolean(process.env.REJECT_GLARE);
  if (glare || fault) await page.addInitScript(rejectColorOnce, glare ? 4 : 1);
  await page.goto(server.resolvedUrls.local[0] + '?render=high&renderAO=.55');
  await page.waitForSelector('canvas[data-tick]');
  // Access the same module instance as the running application, including
  // any Vite query suffix. Do not expose renderer objects from production.
  await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').find(r => r.name.includes('/src/render/index.ts')).name;
    const { readRenderStats } = await import(url);
    const canvas = document.querySelector('canvas[data-tick]');
    window.sampleCourt = () => ({
      tick: Number(canvas.dataset.tick), paused: canvas.dataset.paused,
      rejectedPixels: Number(canvas.dataset.colorRejection ?? 0),
      presenter: canvas.dataset.presenter, ...readRenderStats(canvas),
    });
  });
  const live = await page.evaluate(() => window.sampleCourt());
  assert.equal(live.presenter, 'render');
  if (glare) assert.equal(live.fallback, 'no-glare');
  assert.ok(live.calls > 4 && live.triangles > 100);
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'live.png' });
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Match paused' }).waitFor();
  const paused = await page.evaluate(() => window.sampleCourt());
  if (live.hdr) {
    await page.waitForFunction(() => {
      const frame = window.sampleCourt();
      return (frame.accumulated === 8 || frame.fallback === 'no-history') && frame.calls === 1;
    });
  }
  const settled = await page.evaluate(() => window.sampleCourt());
  assert.equal(settled.tick, paused.tick);
  assert.equal(settled.paused, 'true');
  // The performance controller may switch to a smaller surface between
  // the two measurements. Verify the allocation for each actual size.
  const bytes = frame => {
    if (!frame.hdr) return 0;
    const scene = frame.width * frame.height * 12 * (1 + frame.samples);
    const halo = frame.fallback === 'no-glare' ? 0 : Math.ceil(frame.width / 4) * Math.ceil(frame.height / 4) * 16;
    return scene + halo;
  };
  assert.equal(live.targetBytes, bytes(live));
  if (live.hdr) {
    assert.equal(settled.occlusion, .55);
    // The performance controller can shrink the surface before pause
    // settles. A smaller target may successfully retry accumulation.
    if (fault) assert.ok(settled.rejectedPixels > 0);
    const held = fault && settled.width * settled.height >= settled.rejectedPixels;
    assert.equal(settled.fallback, held ? 'no-history' : live.fallback);
    assert.equal(settled.targetBytes - bytes(settled), held ? 0 : 8 * settled.width * settled.height);
    assert.ok(settled.targetBytes <= 128 * 1024 * 1024);
  }
  // The performance controller can unfreeze light-space maps while the
  // simulation tick stays still. Inspect the host API, not private objects.
  if (process.env.REFRESH) {
    const trace = await page.evaluate(async () => {
      const url = performance.getEntriesByType('resource').find(r => r.name.includes('/src/perf/index.ts')).name;
      const { invalidatePausedShadows } = await import(url);
      const canvas = document.querySelector('canvas[data-tick]');
      invalidatePausedShadows(canvas);
      const records = [];
      for (let i = 0; i < 180; i++) {
        await new Promise(resolve => requestAnimationFrame(resolve));
        const { calls, accumulated } = window.sampleCourt();
        if (records.at(-1)?.calls !== calls || records.at(-1)?.accumulated !== accumulated)
          records.push({ calls, accumulated });
        if (records.length > 1 && calls === 1 && accumulated === 8) break;
      }
      return records;
    });
    console.table(trace);
    assert.ok(trace.some(frame => frame.calls > 10 && frame.accumulated === 1));
    assert.equal(trace.at(-1).calls, 1);
  }
  if (process.env.CAPTURE) await page.screenshot({ path: process.env.CAPTURE + 'paused.png' });
  await page.getByRole('button', { name: 'Resume' }).click();
  await page.waitForFunction(tick => {
    const frame = window.sampleCourt();
    return frame.tick > tick && frame.accumulated === 0 && frame.calls > 4;
  }, settled.tick);
  const resumed = await page.evaluate(() => window.sampleCourt());
  assert.equal(resumed.paused, 'false');
  assert.equal(resumed.hdr, live.hdr);
  assert.equal(resumed.fallback, live.fallback);
  assert.equal(resumed.targetBytes, bytes(resumed));
  assert.deepEqual(errors, []);
  console.log({ live, settled, resumed });
} finally {
  await browser?.close();
  await server.close();
}
