// Real WebGL calibration on the venue rig. The ramp samples the output transform
// independently of lighting. Only the 12 matte cards receive the court lights.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(server.resolvedUrls.local[0] + 'tests/render/?tier=medium');
  await page.waitForSelector('canvas[data-report]');
  const rows = await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').find(r => r.name.includes('/three.js?')).name;
    const { Color, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera,
      PlaneGeometry, Scene, WebGLRenderer } = await import(url);
    const { createModule } = await import('/src/render/index.ts');
    const { createLighting } = await import('/src/lighting/index.ts');
    const { kits } = await import('/src/characters/body.ts');
    const renderer = new WebGLRenderer({ antialias: true });
    const canvas = renderer.domElement, scene = new Scene();
    const camera = new PerspectiveCamera(35, 16 / 9, .05, 55);
    camera.position.set(0, 5, 0);
    camera.up.set(0, 0, -1);
    camera.lookAt(0, 0, 0);
    const ctx = { renderer, scene, camera, canvas, root: document.body };
    const presenter = createModule(ctx);
    presenter.resize(640, 360, 1);
    const geometry = new PlaneGeometry(.18, .18);
    function patch(x, z, material) {
      const mesh = new Mesh(geometry, material);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, .77, z);
      scene.add(mesh);
      return mesh;
    }
    const matte = new MeshStandardMaterial({ color: 0x767676, roughness: 1 });
    const cards = [-.6, 0, .6].flatMap(x => [-1.2, -.68, .68, 1.2].map(z => patch(x, z, matte)));
    const ramp = [0, .005, .01, .02, .04, .08, .18, .36, .72, 1, 1.5, 2, 4, 8];
    const middle = ramp.indexOf(.18);
    // Sample the actual two vertex paints at half and full light, independent
    // of pose, subsurface scattering, specular glints and the surrounding kit.
    const tones = kits.map(({ tone }) => new Color(tone));
    const signals = [
      ...ramp.map(v => new Color(v, v, v)),
      new Color(1.6, 1.55, 1.5), new Color(1.6, .05, .02), new Color(.02, .22, 1.6),
      ...tones.map(t => t.clone().multiplyScalar(.5)),
    ];
    const strip = signals.map((color, i) =>
      patch((i - (signals.length - 1) / 2) * .22, 0, new MeshBasicMaterial({ color })));
    const gl = renderer.getContext();
    const buffer = new Uint8Array(4);
    function sample(mesh) {
      const p = mesh.position.clone().project(camera);
      gl.readPixels((1 + p.x) * 320, (1 + p.y) * 180, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, buffer);
      return Array.from(buffer.subarray(0, 3));
    }

    const results = [];
    for (const tier of ['low', 'medium', 'high', 'medium']) {
      presenter.configure({ tier, exposureEV: 0, glare: 0 });
      const lighting = createLighting(ctx, tier);
      const calibration = () => [renderer.toneMapping, renderer.toneMappingExposure];
      const original = calibration();
      // Draw outside the presenter on either side of a graded frame. These
      // calls must still use the host's own Neutral program for this material.
      function hostSample() {
        renderer.render(scene, camera);
        return sample(strip[1]);
      }
      const before = hostSample();
      presenter.present();
      const { hdr, targetBytes } = presenter.stats();
      const readings = cards.map(sample);
      const mean = [0, 1, 2].map(i => readings.reduce((sum, p) => sum + p[i], 0) / readings.length);
      const pixels = strip.map(sample);
      presenter.configure({ exposureEV: 1 });
      presenter.present();
      const twice = sample(strip[middle]);
      const skin = tones.map((t, i) => {
        const at = strip.length - tones.length + i;
        return [t.clone().convertLinearToSRGB().toArray(), pixels[at], sample(strip[at])];
      });
      const after = hostSample();
      results.push({
        tier, hdr, targetBytes, before, after, original, active: calibration(), mean,
        twice, expected: pixels[ramp.indexOf(.36)], values: pixels.slice(0, ramp.length),
        colours: pixels.slice(ramp.length, ramp.length + 3), skin, error: gl.getError(),
      });
      lighting.dispose();
    }
    presenter.dispose();
    geometry.dispose();
    matte.dispose();
    strip.forEach(mesh => mesh.material.dispose());
    renderer.dispose();
    return results;
  });
  const y = ([r, g, b]) => .2126 * r + .7152 * g + .0722 * b;
  const spread = rgb => Math.max(...rgb) - Math.min(...rgb);
  const ratios = rgb => rgb.map(c => c / (rgb[0] + rgb[1] + rgb[2]));
  for (const row of rows) {
    const { tier, hdr, targetBytes, before, after, original, active, mean, twice, expected, values, colours, error } = row;
    const ramp = values.map(y);
    const [white, red, blue] = colours;
    // Display RGB ratios are a cast check, not a physical skin measurement.
    const drift = row.skin.map(([paint, dim, bright]) => {
      const reference = ratios(paint);
      return Math.max(...[dim, bright].flatMap(rgb => ratios(rgb).map((c, i) => Math.abs(c - reference[i]))));
    });
    console.log(tier, { mean, ramp: ramp.map(Math.round), white, red, blue, drift });
    assert.equal(error, 0);
    assert.equal(hdr, tier === 'high');
    if (!hdr) assert.equal(targetBytes, 0);
    assert.deepEqual(active, original);
    assert.deepEqual(before, after, 'host program changed');
    assert.ok(ramp[1] > y(after) + 3, 'no distinction between graded and host programs');
    assert.ok(spread(mean) < 2 && y(mean) > 130 && y(mean) < 150, 'unbalanced gray cards');
    assert.ok(ramp[0] <= 1 && ramp[1] >= 2, 'lost separation at black');
    assert.ok(ramp.every((v, i) => i === 0 || v > ramp[i - 1]), 'plateau or reversal');
    assert.ok(Math.abs(y(twice) - y(expected)) < 2, 'one stop should double the linear signal');
    assert.ok(y(white) > 235 && y(white) < 251 && spread(white) < 5, 'tinted or clipped white');
    assert.ok(red[0] - red[1] > 100 && blue[2] - blue[1] > 100, 'bleached trim');
    assert.ok(drift.every(v => v < .025), 'excessive skin cast');
    assert.ok(ramp.every((v, i) => Math.abs(v - y(rows[0].values[i])) < 2), 'output differs across tiers');
  }
  assert.deepEqual(rows[1], rows[3], 'stale programs after HDR switch');
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
