// CPU-only bake measurements. Browser shader compilation, scene modelling and
// GPU uploads are deliberately outside the measured intervals.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 5178 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0] + 'tests/materials/fixture.html?view=match');
  await page.locator('output').filter({ hasText: 'draws' }).waitFor();
  const rows = await page.evaluate(async () => {
    const { createMaterialLibrary, surfaces } = await import('/src/materials/index.ts');
    const rows = [];
    for (const quality of ['high', 'medium', 'low']) {
      const timings = new Map();
      function record(name, start) {
        const elapsed = performance.now() - start;
        if (!timings.has(name)) timings.set(name, []);
        timings.get(name).push(elapsed);
      }
      for (let i = 0; i < 27; i++) {
        const start = performance.now();
        const lib = createMaterialLibrary({ quality });
        for (const kind of ['ball', 'skin', 'hair', 'eye', 'textile']) {
          const t = performance.now();
          if (kind === 'ball') lib.get(kind);
          else lib.instantiate(kind, { vertexColors: true, uv: kind === 'textile' }).dispose();
          record(kind, t);
        }
        record('match', start);
        lib.dispose();
        if (i < 11) {
          const all = createMaterialLibrary({ quality });
          const begin = performance.now();
          for (const surface of surfaces) {
            const t = performance.now();
            all.get(surface);
            record('full/' + surface, t);
          }
          record('full', begin);
          all.dispose();
        }
      }
      for (const [kind, [first, ...samples]] of timings) {
        samples.sort((a, b) => a - b);
        const quantile = p => samples[Math.floor((samples.length - 1) * p)].toFixed(2);
        rows.push({ quality, kind, samples: samples.length, first: first.toFixed(2),
          median: quantile(0.5), p95: quantile(0.95) });
      }
    }
    return rows;
  });
  console.log('CPU preparation times in milliseconds');
  console.table(rows);
} finally {
  await browser?.close();
  await server.close();
}
