// Optional browser verification. Uses the integration runner's playwright-core.
import { strict as assert } from 'node:assert';
import { createRequire } from 'node:module';
import { createServer } from 'vite';
import { rejectContactOnce } from './reject-contact.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const server = await createServer({ server: { host: '127.0.0.1', port: 5198 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => {
    if (m.type() === 'error' || m.text().includes('INVALID_OPERATION')) errors.push(m.text());
  });

  // Fault injection only overrides capability answers. Rendering remains real WebGL.
  await page.addInitScript(() => {
    const mode = new URLSearchParams(location.search).get('fault');
    const api = WebGL2RenderingContext.prototype;
    const link = api.linkProgram;
    api.linkProgram = function(program) {
      link.call(this, program);
      if (this.getUniformLocation(program, 'surfaceDepth') !== null)
        this.canvas.dataset.sampler = 'active';
    };
    if (mode === 'no-hdr') {
      const extension = api.getExtension;
      api.getExtension = function(name) {
        return name === 'EXT_color_buffer_float' ? null : extension.call(this, name);
      };
    }
    if (mode === 'incomplete-target') {
      const check = api.checkFramebufferStatus;
      api.checkFramebufferStatus = function(target) {
        if (this.getParameter(this.FRAMEBUFFER_BINDING)) return this.FRAMEBUFFER_UNSUPPORTED;
        return check.call(this, target);
      };
    }
  });
  await page.addInitScript(rejectContactOnce);
  const comparisons = [];
  for (const [tier, width, height, params] of [
    ['medium', 960, 540, ''], ['medium', 960, 540, 'renderDpr=1.5'], ['low', 390, 844, 'shot=end'],
    ['high', 640, 360, 'shot=end&still&recover'],
    ['high', 640, 360, 'shot=end&still&recover&renderAO=.55&fault=no-depth'],
    ['high', 640, 360, 'shot=end&renderAO=.55&fault=incomplete-target'],
    ['medium', 640, 360, 'rig&renderEV=1'], ['high', 640, 360, 'rig&renderEV=1'],
    ['high', 640, 360, 'shot=end&switch'], ['high', 640, 360, 'shot=end&pause'],
    ['high', 640, 360, 'shot=end&still&relight'],
    ['high', 640, 360, 'still&renderAO=.55&adjustAO'],
    ['high', 640, 360, 'renderAO=.55'], ['medium', 640, 360, 'renderAO=.55'],
    ['high', 640, 360, 'signed'], ['high', 640, 360, 'signed&still'],
    ['high', 640, 360, 'compare&raw'], ['high', 640, 360, 'compare'],
    ['high', 640, 360, 'compare&still'], ['high', 640, 360, 'still&reuse'], ['high', 640, 360, 'limited'], ['high', 640, 360, 'shot=broadside'],
    ['high', 640, 360, 'shot=broadside&adaptive'],
    ['high', 640, 360, 'shot=broadside&render=high&fault=no-hdr'],
    ['high', 640, 360, 'shot=broadside&fault=incomplete-target'],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto(server.resolvedUrls.local[0] + 'tests/render/?tier=' + tier + '&' + params);
    const recover = params.includes('recover');
    const canvas = page.locator(recover ? 'canvas[data-recovered]' : 'canvas[data-report]');
    await canvas.waitFor({ timeout: 60000 });
    const report = JSON.parse(await canvas.getAttribute('data-report'));
    assert.equal(report.error, 0);
    if (params.includes('renderDpr=1.5')) {
      assert.equal(report.width, 1440);
      assert.equal(report.height, 810);
      assert.equal(report.targetBytes, 0);
    }
    if (params.includes('render=high')) assert.equal(report.tier, 'high');
    assert.deepEqual(report.active, report.calibration);
    if (params.includes('renderAO') && !params.includes('fault=')) assert.equal(report.occlusion, report.hdr ? .55 : 0);
    if (!recover) assert.equal(await canvas.getAttribute('data-sampler'), report.occlusion ? 'active' : null);
    if (params.includes('adjustAO') && report.hdr) {
      assert.deepEqual(JSON.parse(await canvas.getAttribute('data-adjust')), [8, 1, 2, 1, 1]);
    }
    if (params.includes('rig')) {
      assert.equal(report.active[1], .9);
      assert.equal(report.exposure, 1.8);
    }
    assert.ok(report.extent <= .89001);
    assert.ok(report.targetBytes <= 128 * 1024 * 1024);
    const fault = new URLSearchParams(params).get('fault');
    if (fault === 'no-depth') {
      assert.equal(report.fallback, fault);
      assert.equal(report.hdr, true);
      assert.equal(report.occlusion, 0);
      assert.ok(report.calls > 4);
    } else if (fault) {
      assert.equal(report.fallback, fault);
      assert.equal(report.hdr, false);
      assert.equal(report.targetBytes, 0);
    }
    if (params.includes('shot=broadside')) {
      const { width, top, bottom, ballDiameterPx } = report.court;
      assert.ok(width >= .31 && width <= .32);
      assert.ok(Math.abs(top - .53) < .005 && Math.abs(bottom - .67) < .005);
      if (params.includes('adaptive')) {
        assert.equal(report.width, 512);
        assert.equal(report.height, 288);
        assert.ok(ballDiameterPx > 2 && ballDiameterPx < 2.4);
      } else assert.ok(ballDiameterPx > 2.5 && ballDiameterPx < 3);
    }
    if (recover) {
      const after = JSON.parse(await canvas.getAttribute('data-recovered'));
      assert.equal(after.error, 0);
      if (fault === 'no-depth') {
        assert.equal(after.fallback, null);
        assert.equal(after.occlusion, .55);
        assert.equal(after.samples, report.samples);
      }
      assert.equal(report.accumulated, report.hdr ? 8 : 0);
      assert.equal(after.accumulated, after.hdr ? 1 : 0);
      assert.ok(after.triangles > 1000, 'Restored draw must contain court geometry');
    }
    if (params.includes('pause') && report.hdr) {
      const trace = JSON.parse(await canvas.getAttribute('data-trace'));
      assert.deepEqual(trace.map(t => t.accumulated), [0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 8, 1, 0]);
      assert.equal(trace[10].calls, 1);
      assert.ok(trace[10].triangles < 10);
      assert.equal(trace[10].targetBytes - trace[0].targetBytes, 16 * width * height);
      assert.deepEqual(trace[12], trace[0]);
    }
    if (params.includes('relight') && report.hdr) {
      const trace = JSON.parse(await canvas.getAttribute('data-relight'));
      assert.deepEqual(trace, [8, 1, 1, 1, 1, 2, 3, 4, 5, 6, 7, 8]);
    }
    if (params.includes('switch')) {
      const trace = JSON.parse(await canvas.getAttribute('data-trace'));
      assert.deepEqual(trace.slice(0, 4), trace.slice(4));
      const [still, live, off, direct] = trace;
      if (still.hdr) {
        assert.equal(still.accumulated, 2);
        assert.equal(live.accumulated, 0);
        assert.equal(still.textures - live.textures, 2);
        assert.equal(live.textures - off.textures, 2);
      }
      assert.equal(direct.targetBytes, 0);
      assert.equal(direct.width, 480);
    }
    const png = await page.screenshot();
    if (params.includes('limited') && report.hdr && report.samples === 4) {
      const [first, next] = JSON.parse(await canvas.getAttribute('data-limited'));
      assert.equal(first.calls, report.calls);
      assert.equal(first.width, width);
      assert.equal(first.targetBytes, report.targetBytes);
      assert.equal(next.accumulated, 0);
      assert.equal(next.calls, 1);
      assert.equal(next.targetBytes, report.targetBytes);
      assert.ok(png.toString('base64') === comparisons[1], 'Centred hold must match the original live image');
    }
    if (params.includes('reuse') && report.hdr) {
      const trace = JSON.parse(await canvas.getAttribute('data-reuse'));
      assert.deepEqual(trace.slice(1), [1, 4, 1, 1, 4, 1]);
      assert.ok(png.toString('base64') === comparisons[2], 'Cached and fresh glare must be identical');
    }
    if (params.includes('compare') && report.hdr) comparisons.push(png.toString('base64'));
    const metrics = await page.evaluate(async ({ data, ballX, ballY }) => {
      const img = new Image();
      img.src = 'data:image/png;base64,' + data;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = img.width;
      c.height = img.height;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const pixels = ctx.getImageData(0, 0, c.width, c.height).data;
      let dark = 0, clipped = 0, peak = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const y = .2126 * pixels[i] + .7152 * pixels[i + 1] + .0722 * pixels[i + 2];
        if (y < 3) ++dark;
        if (y > 250) ++clipped;
        const dx = (i / 4) % c.width - ballX, dy = Math.floor(i / 4 / c.width) - ballY;
        if (dx * dx + dy * dy < 9) peak = Math.max(peak, y);
      }
      const patch = (x, y) => {
        const i = 4 * (x + c.width * y);
        return .2126 * pixels[i] + .7152 * pixels[i+1] + .0722 * pixels[i+2];
      };
      const repaired = patch(70, c.height - 51);
      const adjacent = (patch(66, c.height - 51) + patch(74, c.height - 51)) * .5;
      return { repaired, adjacent, dark: 4 * dark / pixels.length, clipped: 4 * clipped / pixels.length, peak };
    }, { data: png.toString('base64'), ballX: report.ballX, ballY: report.ballY });
    console.log({ tier, ...report, ...metrics });
    if (params.includes('signed') && report.hdr) {
      assert.ok(metrics.adjacent > 15);
      assert.ok(Math.abs(metrics.repaired - metrics.adjacent) < 8, 'Invalid sample must match nearby floor');
    }
    assert.ok(metrics.dark < .05 && metrics.clipped < .02 && metrics.peak > 190);
    assert.deepEqual(errors, []);
  }
  if (comparisons.length === 3) {
    const [raw, filtered] = await page.evaluate(async images => {
      const [a, b, still] = await Promise.all(images.map(async data => {
        const img = new Image();
        img.src = 'data:image/png;base64,' + data;
        await img.decode();
        const c = document.createElement('canvas');
        c.width = img.width;
        c.height = img.height;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0);
        return ctx.getImageData(0, 0, c.width, c.height).data;
      }));
      return [a, b].map(pixels => {
        let squared = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          const delta = .2126 * (pixels[i] - still[i]) + .7152 * (pixels[i+1] - still[i+1])
            + .0722 * (pixels[i+2] - still[i+2]);
          squared += delta * delta;
        }
        return Math.sqrt(4 * squared / pixels.length);
      });
    }, comparisons);
    console.log('Display luminance RMS against the locked shot', { raw, filtered });
    assert.ok(filtered < raw, 'Spatial filtering should approach the accumulated image');
  }
} finally {
  await browser?.close();
  await server.close();
}
