// Integration check. Requires the venue, athlete and lighting modules, plus npm run release.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { rejectContactOnce } from './reject-contact.mjs';

const server = await createServer({ server: { host: '127.0.0.1', port: 5197 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: process.env.HARDWARE ? [] : ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text());
  });
  const origin = server.resolvedUrls.local[0];
  const still = Boolean(process.env.STILL);
  const shots = [];
  for (const strength of [0, .55]) {
    await page.goto(origin + 'tests/render/?studio&shot=broadside&render=high&renderAO=' + strength + (still ? '&still' : ''));
    const canvas = page.locator('canvas[data-report]');
    const report = JSON.parse(await canvas.getAttribute('data-report'));
    assert.equal(report.error, 0);
    assert.equal(report.occlusion, strength);
    assert.equal(report.accumulated, still ? 8 : 0);
    const png = await page.screenshot(process.env.CAPTURE ? { path: process.env.CAPTURE + strength + '.png' } : {});
    shots.push({ report, pixels: png.toString('base64') });
  }
  assert.equal(shots[0].report.calls, shots[1].report.calls);
  const metrics = await page.evaluate(async shots => {
    const { ballX, ballY } = shots[0].report;
    const images = await Promise.all(shots.map(async shot => {
      const frame = new Image();
      frame.src = 'data:image/png;base64,' + shot.pixels;
      await frame.decode();
      const c = document.createElement('canvas');
      c.width = frame.width;
      c.height = frame.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(frame, 0, 0);
      return ctx.getImageData(0, 0, c.width, c.height).data;
    }));
    const luminance = (data, i) => .2126 * data[i] + .7152 * data[i + 1] + .0722 * data[i + 2];
    function patch(left, top, width, height) {
      const changes = [];
      let peak = 0, oldPeak = 0;
      for (let y = top; y < top + height; y++) {
        for (let x = left; x < left + width; x++) {
          const offset = (y * 960 + x) * 4;
          const a = luminance(images[0], offset), b = luminance(images[1], offset);
          changes.push(a - b);
          peak = Math.max(peak, b);
          oldPeak = Math.max(oldPeak, a);
        }
      }
      changes.sort((a, b) => a - b);
      return {
        mean: changes.reduce((a, b) => a + b, 0) / changes.length,
        p95: changes[Math.floor(changes.length * .95)], peak, oldPeak,
      };
    }
    // Fixed calibration shot. Normal match cameras are deliberately unconstrained.
    return {
      shoe: patch(257, 390, 46, 22), support: patch(389, 399, 28, 28),
      openFloor: patch(700, 450, 180, 75), blue: patch(367, 296, 46, 18),
      ball: patch(Math.round(ballX) - 4, Math.round(ballY) - 4, 9, 9),
    };
  }, shots);
  console.log({ metrics, calls: shots[1].report.calls });
  assert.ok(metrics.shoe.mean > 0 && metrics.support.mean > 0);
  assert.ok(Math.abs(metrics.openFloor.mean) < .25 && Math.abs(metrics.blue.mean) < .25);
  assert.ok(metrics.ball.peak > 190 && Math.abs(metrics.ball.peak - metrics.ball.oldPeak) < 2);
  const fault = Boolean(process.env.DEPTH_FAULT);
  if (fault) await page.addInitScript(rejectContactOnce);
  const venue = process.env.GRAPHITE ? '&venue=graphite' : '';
  await page.goto(origin + '?render=high&renderAO=.55' + venue + (fault ? '&fault=no-depth' : ''));
  await page.waitForSelector('canvas[data-presented]');
  const info = await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').find(r => r.name.includes('/src/render/index.ts')).name;
    const { readRenderStats } = await import(url);
    const canvas = document.querySelector('canvas[data-presented]');
    const gl = canvas.getContext('webgl2');
    const debug = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      device: debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : 'unspecified',
      timer: Boolean(gl.getExtension('EXT_disjoint_timer_query_webgl2')),
      tick: canvas.dataset.presented, ...readRenderStats(canvas),
    };
  });
  console.log(info);
  assert.equal(info.occlusion, fault ? 0 : .55);
  assert.equal(info.fallback, fault ? 'no-depth' : null);
  assert.ok(info.hdr);
  assert.ok(info.triangles > 1000);
  // A submitted frame can be replaced during a hot reload. Verify the
  // composited centre of the game independently of the scene counters.
  async function inspectFrame(name) {
    const png = await page.screenshot(process.env.CAPTURE ? { path: process.env.CAPTURE + name + '.png' } : {});
    const range = await page.evaluate(async data => {
      const frame = new Image();
      frame.src = 'data:image/png;base64,' + data;
      await frame.decode();
      const ctx = document.createElement('canvas').getContext('2d');
      ctx.drawImage(frame, 280, 184, 400, 236, 0, 0, 200, 118);
      const pixels = ctx.getImageData(0, 0, 200, 118).data;
      let lo = 255, hi = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const y = .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2];
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
      return hi - lo;
    }, png.toString('base64'));
    console.log(name, 'central luminance range', range);
    assert.ok(range > 80, 'Expected a visible court in the composited game frame');
  }
  await inspectFrame('app');
  if (fault) {
    const canvas = page.locator('canvas[data-tick]');
    await canvas.evaluate(c => new Promise((resolve, reject) => {
      const ext = c.getContext('webgl2').getExtension('WEBGL_lose_context');
      if (!ext) return reject(Error('Missing WebGL loss extension'));
      c.addEventListener('webglcontextlost', () => requestAnimationFrame(() => ext.restoreContext()), { once: true });
      c.addEventListener('webglcontextrestored', () => resolve(), { once: true });
      ext.loseContext();
    }));
    await page.waitForSelector('canvas[data-presented]');
    const restored = await canvas.evaluate(async c => {
      const url = performance.getEntriesByType('resource').find(r => r.name.includes('/src/render/index.ts')).name;
      return (await import(url)).readRenderStats(c);
    });
    console.log({ restored });
    assert.equal(restored.occlusion, .55);
    assert.equal(restored.fallback, null);
    assert.ok(restored.triangles > 1000);
    await inspectFrame('restored');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
