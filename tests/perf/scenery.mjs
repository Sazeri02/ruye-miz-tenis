// Compare the same release-WASM tick on the real Vite entry. First-frame
// readback and buffer instrumentation are intentionally outside timing tests.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
let browser;
async function sample(label, width, height, query, control) {
  const page = await browser.newPage({ viewport: { width, height } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    // Remove only the additional culling pass in the control tab.
    let bypassed = false;
    if (control) await page.route('**/src/perf/scenery.ts*', route => {
      bypassed = true;
      return route.fulfill({ contentType: 'application/javascript', body: 'export function cullScenery() {}' });
    });
    await page.addInitScript(() => {
      let uploads = 0, bytes = 0;
      const gl2 = WebGL2RenderingContext.prototype;
      const bufferData = gl2.bufferData;
      gl2.bufferData = function (target, source, ...args) {
        if (this.canvas.parentElement?.id === 'app' && target === this.ARRAY_BUFFER &&
            ArrayBuffer.isView(source) && args.length === 1) {
          uploads++;
          bytes += source.byteLength;
        }
        return bufferData.call(this, target, source, ...args);
      };
      // Stop scheduling after the first complete host submission. Capture
      // before the compositor can discard the default framebuffer.
      const schedule = requestAnimationFrame.bind(window);
      window.requestAnimationFrame = callback => schedule(time => {
        if (window.firstDraw) return;
        callback(time);
        const canvas = document.querySelector('#app canvas[data-presented]');
        if (!canvas) return;
        const gl = canvas.getContext('webgl2');
        const pixels = new Uint8Array(canvas.width * canvas.height * 4);
        gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
        let lit = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i] + pixels[i + 1] + pixels[i + 2] > 40) lit++;
        }
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        const device = ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
        window.firstDraw = { uploads, bytes, device, lit, error: gl.getError(), tick: canvas.dataset.presented,
          digest: crypto.subtle.digest('SHA-256', pixels) };
      });
    });
    await page.goto(server.resolvedUrls.local[0] + query);
    await page.waitForFunction(() => !!window.firstDraw, null, { polling: 100, timeout: 90000 });
    const result = await page.evaluate(async () => {
      const { readRenderStats } = await import('/src/render/index.ts');
      const { width, height, calls, triangles } = readRenderStats(document.querySelector('#app canvas'));
      const { digest, ...rest } = window.firstDraw;
      return { width, height, calls, triangles, ...rest, rgba: Array.from(new Uint8Array(await digest)) };
    });
    assert.equal(bypassed, control);
    assert.deepEqual(errors, []);
    assert.equal(result.error, 0);
    assert.ok(result.lit > width * height * .25, 'Expected a lit court');
    assert.equal(result.tick, '0');
    assert.deepEqual([result.width, result.height], [width, height]);
    if (process.env.PERF_CAPTURE) await page.screenshot({
      path: process.env.PERF_CAPTURE + '-' + label + (control ? '-before.png' : '-after.png'),
    });
    return result;
  } finally { await page.close(); }
}

try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME ?? '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  for (const view of [
    ['broadcast', 960, 540, ''], ['portrait', 390, 844, ''],
    ['player', 640, 360, '?camera=player&venue=graphite'], ['court', 640, 360, '?camera=court'],
  ]) {
    const { rgba: reference, ...before } = await sample(...view, true);
    const { rgba, ...after } = await sample(...view, false);
    console.log(JSON.stringify({ view: view[0], before, after }));
    assert.deepEqual(rgba, reference, view[0] + ' changed the rendered image');
    for (const field of ['calls', 'triangles', 'uploads', 'bytes']) {
      assert.ok(after[field] > 0 && after[field] < before[field], view[0] + ' did not reduce ' + field);
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
