// Run after npm run release. Set CAPTURE to a local prefix to retain inspection images.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 5187 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });

  const captures = new Map();
  async function inspect(query) {
    await page.goto(server.resolvedUrls.local[0] + 'tests/materials/studio.html?shot=' + query);
    await page.locator('canvas[data-ready]').waitFor({ timeout: 60000 });
    assert.deepEqual(errors, []);
    const data = await page.locator('canvas').evaluate(canvas => {
      const gl = canvas.getContext('webgl2');
      const { width, height } = canvas;
      const pixels = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      let lit = 0, bright = 0, skin = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        const red = pixels[i], green = pixels[i + 1], blue = pixels[i + 2];
        if (Math.max(red, green, blue) > 30) lit++;
        if (Math.min(red, green, blue) > 250) bright++;
        if (red > 90 && red > green * 1.15 && green > blue && green > 40) skin++;
      }
      // The native detail lens follows the winning head. The sample
      // straddles both cheeks so it also works with the opposite winner.
      let cheek = 0, crown = 0;
      if (canvas.dataset.reactionTick) {
        for (let y = 56; y < 156; y++) for (let x = 340; x < 600; x++) {
          crown += pixels[4 * ((height - y - 1) * width + x)];
        }
        for (let y = 300; y < 400; y++) for (let x = 320; x < 620; x++) {
          const i = 4 * ((height - y - 1) * width + x);
          cheek += Math.max(0, pixels[i] - pixels[i + 1]);
        }
      }
      let shell;
      if (canvas.dataset.impactTick && location.search.includes('macro')) {
        const strip = y => {
          let sum = 0;
          for (let x = 531; x < 591; x++) sum += pixels[4 * ((height - y - 1) * width + x) + 1];
          return sum / 60;
        };
        // The fixed macro lens covers the same part of the shell
        // regardless of renderer tier. Measure the native ink footprint.
        let dark = 0;
        for (let y = 207; y < 320; y++) for (let x = 390; x < 521; x++) {
          if (pixels[4 * ((height - y - 1) * width + x) + 1] < 140) dark++;
        }
        shell = [strip(120), strip(415), dark];
      }
      return {
        lit: lit / (width * height), clipped: bright / (width * height), skin,
        tier: canvas.dataset.ready, reactionTick: Number(canvas.dataset.reactionTick || 0),
        cheek: cheek / 30000, crown: crown / 26000,
        impactTick: Number(canvas.dataset.impactTick || 0), shell,
      };
    });
    console.log(query, data);
    captures.set(query, data);
    const requested = new URLSearchParams('shot=' + query).get('materialTier');
    if (requested) assert.equal(data.tier, requested);
    if (query.startsWith('winner')) assert.ok(data.reactionTick > 12, 'Missing native winner reaction');
    assert.ok(data.lit > 0.1 && data.clipped < 0.05, 'Studio exposure outside inspection range');
    if (query.startsWith('impact')) assert.ok(data.impactTick > 12, 'Missing native paddle contact');
    if (query.includes('macro')) {
      const [top, bottom] = data.shell;
      assert.ok(top > bottom + 15 && top < 253 && bottom > 130, 'Check ball lighting or lens occlusion');
    } else assert.ok(data.skin > 250, 'No warm skin visible in the frame');
    if (process.env.CAPTURE) {
      await page.locator('canvas').screenshot({ path: process.env.CAPTURE + query.replace(/\W/g, '-') + '.png' });
    }
  }
  const views = process.argv.slice(2);
  for (const view of views.length ? views : [
    'reaction', 'reaction&side=1', 'contact', 'contact&moisture=1', 'sideline',
    'contact&equipment', 'follow&paint', 'follow&paint&venue=graphite',
    'impact', 'impact&macro', 'impact&macro&materialTier=medium', 'impact&macro&materialTier=low',
    'winner', 'winner&detail', 'winner&detail&moisture=1',
    'winner&detail&materialTier=medium', 'winner&detail&moisture=1&materialTier=medium',
    'winner&detail&eyes', 'winner&detail&eyes&materialTier=medium', 'winner&detail&eyes&materialTier=low',
    'reaction&detail', 'reaction&detail&moisture=1', 'reaction&side=1&detail&moisture=1',
  ]) await inspect(view);
  const highInk = captures.get('impact&macro')?.shell?.[2];
  if (highInk !== undefined) {
    assert.ok(highInk > 250 && highInk < 4500, 'Inspect native stamp orientation at +20 ticks');
    for (const tier of ['medium', 'low']) {
      const ink = captures.get('impact&macro&materialTier=' + tier)?.shell?.[2];
      if (ink !== undefined) assert.ok(Math.abs(ink / highInk - 1) < 0.2, 'Check the printed area at ' + tier);
    }
  }
  for (const tier of ['', '&materialTier=medium']) {
    const dry = captures.get('winner&detail' + tier);
    const wet = captures.get('winner&detail&moisture=1' + tier);
    if (dry !== undefined && wet !== undefined) {
      assert.equal(wet.reactionTick, dry.reactionTick, 'Compare the same frame of the native reaction');
      assert.ok(dry.crown > wet.crown + 1, 'Check activity on the character hair shader');
      assert.ok(wet.cheek > dry.cheek + 0.5, 'No visible cheek response. Check head skin indices and weights');
    }
  }
} finally {
  await browser?.close();
  await server.close();
}
