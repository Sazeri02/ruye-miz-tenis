// Reproduce contaminated black texels on odd-size half-float buffers.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

const server = await createServer({ server: { host: '127.0.0.1', port: 5208 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 641, height: 361 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !m.location().url.endsWith('/favicon.ico')) errors.push(m.text());
  });
  for (const mode of ['raw', 'raw&still']) {
    await page.goto(server.resolvedUrls.local[0] + 'tests/render/?signed&render=high&' + mode);
    await page.waitForSelector('canvas[data-report]');
    const png = await page.screenshot(process.env.CAPTURE ? { path: process.env.CAPTURE + mode + '.png' } : {});
    const result = await page.evaluate(async encoded => {
      const image = new Image();
      image.src = 'data:image/png;base64,' + encoded;
      await image.decode();
      const c = document.createElement('canvas');
      const ctx = c.getContext('2d');
      ctx.drawImage(image, 80, image.height - 76, 76, 56, 0, 0, 76, 56);
      const pixels = ctx.getImageData(0, 0, 76, 56).data;
      let black = 0, leaked = 0, lit = 0;
      for (let y = 0; y < 56; y++) {
        for (let x = 1; x < 75; x++) {
          const r = pixels[4 * (x + y * 76)];
          if (x % 2) {
            black++;
            if (r > 2) leaked++;
          } else if (x % 4 === 2 && r > 10) lit++;
        }
      }
      ctx.drawImage(image, 160, image.height - 76, 30, 56, 0, 0, 30, 56);
      const edge = ctx.getImageData(0, 0, 30, 56).data;
      const code = (x, y) => edge[4 * ((75 - y) * 30 + x - 160)];
      const dark = Math.abs(code(174, 40) - code(172, 40));
      const light = Math.abs(code(175, 54) - code(177, 54));
      const pair = Math.max(...[[174, 26], [174, 27], [175, 65], [175, 66]].map(([x, y]) =>
        Math.abs(code(x, y) - code(x === 174 ? 172 : 177, y))));
      return { black, leaked, lit, dark, light, pair };
    }, png.toString('base64'));
    console.log(mode, result);
    assert.ok(result.lit > 900, 'Missing shaded court');
    assert.equal(result.leaked, 0);
    assert.ok(result.pair <= 2, 'Repair crossed the boundary at adjacent failures');
    assert.ok(result.dark <= 2 && result.light <= 2, 'Repair crossed the material boundary');
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
