import { recoverPaused } from './pausedRecovery.mjs';
// Diagnostic readback stalls the driver. Do not use these frames for latency.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const width = Number(process.env.PERF_WIDTH ?? 960);
const height = Number(process.env.PERF_HEIGHT ?? 540);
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
  await page.goto(server.resolvedUrls.local[0] + '?render=medium');
  const court = page.locator('#app canvas[data-presented]');
  await court.waitFor({ timeout: 60000 });
  await page.keyboard.press('Escape');
  await page.getByRole('dialog', { name: 'Match paused' }).waitFor();
  const inspect = () => court.evaluate(async canvas => {
    const { beginPassCapture, beginStreamCapture, invalidatePausedShadows } = await import('/src/perf/index.ts');
    const gl = canvas.getContext('webgl2');
    const tick = canvas.dataset.tick;
    const next = (request = true) => new Promise((resolve, reject) => {
      const observer = new MutationObserver(() => {
        observer.disconnect();
        clearTimeout(deadline);
        if (canvas.dataset.presented !== tick) reject(Error('Pause changed tick'));
        else resolve();
      });
      const deadline = setTimeout(() => {
        observer.disconnect();
        reject(Error('No paused submission'));
      }, 10000);
      observer.observe(canvas, { attributes: true, attributeFilter: ['data-presented'] });
      if (request) canvas.dispatchEvent(new Event('studio:request-frame'));
    });
    const read = () => {
      const data = new Uint8Array(canvas.width * canvas.height * 4);
      gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      if (gl.getError() || data.length === 0) throw Error('Invalid readback');
      return data;
    };
    for (let i = 0; i < 4; i++) await next();
    const first = read();
    // The medium presenter must hold the completed frame without drawing
    // until the host receives a deliberate refresh request.
    let idleDraws = 0;
    const idle = new MutationObserver(() => ++idleDraws);
    idle.observe(canvas, { attributeFilter: ['data-presented'] });
    try {
      for (let i = 0; i < 8; ++i) await new Promise(requestAnimationFrame);
    } finally { idle.disconnect(); }
    const stop = beginPassCapture(canvas);
    const uploads = beginStreamCapture(canvas);
    let transfers;
    let rows;
    try {
      for (let i = 0; i < 5; i++) await next();
      rows = stop();
      transfers = uploads();
    } finally { stop(); uploads(); }
    const last = read();
    const refresh = beginPassCapture(canvas);
    const redrawn = next(false);
    invalidatePausedShadows(canvas);
    await redrawn;
    const refreshed = read();
    const refreshedCalls = refresh().filter(r => r.pass === 'shadow').reduce((n, r) => n + r.calls, 0);
    if (first.length !== last.length || last.length !== refreshed.length)
      throw Error('Drawing buffer changed during comparison');
    let changed = 0;
    let refreshDelta = 0;
    let lit = 0;
    for (let i = 0; i < first.length; i += 4) {
      if (first[i] + first[i+1] + first[i+2] > 40) lit++;
      if (last[i] !== refreshed[i] || last[i+1] !== refreshed[i+1] || last[i+2] !== refreshed[i+2]) refreshDelta++;
      if (first[i] !== last[i] || first[i+1] !== last[i+1] || first[i+2] !== last[i+2]) changed++;
    }
    const shadow = rows.filter(r => r.pass === 'shadow');
    return {
      tick, idleDraws, width: canvas.width, height: canvas.height, changed, lit, refreshDelta, refreshedCalls,
      palettes: transfers.filter(r => r.source === 'characters/boneTexture').reduce((n,r) => n + r.writes, 0),
      shadowCalls: shadow.reduce((n, r) => n + r.calls, 0),
      shadowTriangles: shadow.reduce((n, r) => n + r.triangles, 0),
      calls: rows.reduce((n, r) => n + r.calls, 0),
    };
  });
  function verify(result) {
    console.log(result);
    assert.ok(result.calls > 0 && result.lit > 0.25 * result.width * result.height);
    assert.equal(result.idleDraws, 0);
    assert.equal(result.palettes, 0);
    assert.equal(result.changed, 0);
    assert.equal(result.shadowCalls, 0);
    assert.equal(result.shadowTriangles, 0);
    assert.ok(result.refreshedCalls > 0);
    assert.equal(result.refreshDelta, 0, 'Shadow cache did not match a live re-render');
  }
  const result = await inspect();
  verify(result);
  if (process.env.PERF_RECOVERY === '1') {
    await recoverPaused(page, court, { width, height }, result.tick);
    const rotated = await inspect();
    assert.equal(rotated.tick, result.tick);
    verify(rotated);
  }
  if (process.env.PERF_CAPTURE) await page.screenshot({ path: process.env.PERF_CAPTURE });
  await page.keyboard.press('Escape');
  await page.waitForFunction(tick => Number(document.querySelector('canvas[data-presented]').dataset.presented) > Number(tick), result.tick);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
