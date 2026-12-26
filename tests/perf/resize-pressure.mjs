// A diagnostic for repeated, severe overload. No artificial timing or GL changes.
// A stable viewport tier must preserve its overload policy through a resize.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME ?? '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  const court = page.locator('#app canvas[data-presented]');
  await court.waitFor({ timeout: 90000 });
  const handle = await court.evaluateHandle(async canvas => {
    const { readPresentationStatus, beginPassCapture } = await import('/src/perf/index.ts');
    const next = () => new Promise(requestAnimationFrame);
    const state = () => readPresentationStatus(canvas);
    for (let i = 0; i < 48 && !state().preferContacts; ++i) await next();
    if (!state().preferContacts || state().mapped)
      throw Error('Requires sustained severe misses with the automatic profile');
    return async width => {
      for (let i = 0; i < 32 && canvas.clientWidth !== width; ++i) await next();
      if (canvas.clientWidth !== width) throw Error('Viewport did not resize');
      for (let i = 0; i < 3; ++i) await next();
      const stop = beginPassCapture(canvas);
      let frames = 0;
      const marker = new MutationObserver(() => frames++);
      marker.observe(canvas, { attributeFilter: ['data-presented'] });
      try {
        for (let i = 0; i < 48 && frames < 5; ++i) await next();
        const rows = stop();
        return { width, frames, buffer: [canvas.width, canvas.height], ...state(),
          depthDraws: rows.filter(r => r.pass === 'shadow').reduce((n,r) => n+r.calls, 0) };
      } finally { marker.disconnect(); stop(); }
    };
  });
  try {
    const samples = [];
    for (const width of [960, 976]) {
      if (width !== 960) await page.setViewportSize({ width, height: 540 });
      samples.push(await handle.evaluate((read, w) => read(w), width));
      if (process.env.PERF_CAPTURE) await page.screenshot({ path: process.env.PERF_CAPTURE + '-' + width + '.png' });
    }
    console.table(samples);
    assert.ok(samples.every(r => r.frames === 5 && r.preferContacts && !r.mapped && r.depthDraws === 0));
    assert.deepEqual(errors, []);
  } finally { await handle.dispose(); }
} finally {
  await browser?.close();
  await server.close();
}
