// Run from the project root with the integration toolchain installed.
import assert from 'node:assert/strict';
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
  const page = await browser.newPage({ viewport: { width: 1120, height: 720 } });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', event => { if (event.type() === 'error') errors.push(event.text()); });

  async function inspect(query) {
    await page.goto(server.resolvedUrls.local[0] + 'tests/materials/fixture.html?' + query);
    await page.locator('output').filter({ hasText: 'draws' }).waitFor();
    const metrics = await page.locator('canvas').evaluate(canvas => {
      const gl = canvas.getContext('webgl2');
      const { width, height } = canvas;
      const data = new Uint8Array(4 * width * height);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      const rgb = (x, y) => {
        const p = 4 * ((height - 1 - y) * width + x);
        return Array.from(data.subarray(p, p + 3));
      };
      const view = new URLSearchParams(location.search).get('view');
      if (view === 'diffusion') {
        const mid = (width - 1) / 2;
        const row = Array.from({ length: width }, (_, i) => rgb(i, height / 2));
        const integral = [0, 1, 2].map(c => 2 * row.reduce((sum, p) => sum + p[c], 0) / (255 * width));
        // Compare consecutive slopes either side of zero over Δ(n·l) ≈ 0.047.
        const bend = row[mid].map((value, c) => row[mid - 12][c] + row[mid + 12][c] - 2 * value);
        return { integral, bend, grazing: row[mid], shaded: row[mid - 64], back: row[0] };
      }
      if (view === 'fabric') {
        function measure(x0) {
          const mean = [0, 0, 0];
          for (let y = 80; y < 360; y++) for (let x = x0; x < x0 + 340; x++) {
            const p = 4 * (y * width + x);
            for (let i = 0; i < 3; i++) mean[i] += data[p + i];
          }
          return mean.map(v => v / (280 * 340));
        }
        return { paint: [...measure(80), ...measure(670)] };
      }
      if (view === 'portrait') {
        let peak = 0, bright = 0;
        for (let y = 0; y < height; y++) for (let x = 350; x < 750; x++) {
          const green = data[4 * (y * width + x) + 1];
          peak = Math.max(peak, green);
          if (green > 225) bright++;
        }
        return { peak, bright };
      }
      if (view === 'translation') return JSON.parse(canvas.dataset.translation);
      if (view === 'replay' || view === 'match') {
        // Within the white ball, the dark printed pixels should follow its rotation.
        let sum = 0, count = 0, minimum = 255;
        for (let y = 160; y < 280; y++) for (let x = view === 'match' ? 410 : 470; x < (view === 'match' ? 690 : 720); x++) {
          const value = Math.max(...rgb(x, y));
          if (value < 105) { count++; sum += x; }
          if (x >= 510 && x < 590) minimum = Math.min(value, minimum);
        }
        // Repeated vertical edges from undersampled rapid horizontal
        // rotation are visible as a ripple at half the sample spacing.
        let ripple = 0;
        for (let y = 230; y < 258; y++) for (let x = 525; x < 575; x++) {
          ripple += Math.abs(rgb(x, y)[1] - (rgb(x - 5, y)[1] + rgb(x + 5, y)[1]) / 2);
        }
        let transition = 0;
        for (let y = 182; y < 260; y++) for (let x = 505; x < 602; x++) {
          const green = rgb(x, y)[1];
          if (green >= 65 && green < 150) transition++;
        }
        return { count, centre: count ? sum / count : null, minimum, transition, ripple: ripple / (28 * 50) };
      }
      if (view === 'court') {
        return { floor: rgb(160, 365), table: rgb(385, 306), shadow: rgb(450, 390) };
      }
      const background = rgb(2, 2);
      const centres = Array.from({ length: 10 }, (_, i) => rgb(114 + 218 * (i % 5), i < 5 ? 110 : 328));
      const visible = centres.filter(c => c.some((n, i) => Math.abs(n - background[i]) > 3)).length;
      return { visible, centres };
    });
    assert.deepEqual(errors, []);
    if (process.env.CAPTURE) {
      const name = query.replaceAll(/[^a-zA-Z0-9]/g, '-');
      await page.locator('canvas').screenshot({ path: process.env.CAPTURE + name + '.png' });
    }
    const summary = await page.locator('output').innerText();
    console.log(query, summary, JSON.stringify(metrics));
    return { ...metrics, summary };
  }

  for (const quality of ['low', 'medium', 'high']) {
    const result = await inspect('quality=' + quality);
    assert.equal(result.visible, 10);
    assert.ok(result.summary.includes('10 draws'));
    assert.ok(result.summary.endsWith(quality === 'low' ? ' 1 textures' : ' 17 textures'));
    if (quality === 'high') {
      const prepared = await inspect('quality=high&prepare&remount');
      const history = JSON.parse(await page.locator('canvas').getAttribute('data-remount'));
      assert.deepEqual(history, [[17, 0, 0], [17, 0, 0], [1, 0, 0]]);
      assert.deepEqual(prepared.centres, result.centres);
    }
  }
  const base = await inspect('view=fabric&paint&quality=low');
  for (const tier of ['medium', 'high']) {
    const { paint } = await inspect('view=fabric&paint&quality=' + tier);
    assert.ok(paint.every((value, i) => Math.abs(value - base.paint[i]) < 6),
      'Quality change altered the vertex-painted jersey');
  }
  const sweep = await inspect('view=diffusion');
  assert.ok(sweep.integral.every(n => Math.abs(n - 0.5) < 0.002), 'Skin diffusion changed channel energy');
  assert.ok(sweep.bend.every(n => Math.abs(n) <= 4), 'Hard crease at the skin terminator');
  const [red, green, blue] = sweep.grazing;
  assert.ok(red > green && green > blue && blue > 0, 'Expected a warm, soft terminator');
  assert.ok(sweep.shaded[0] > 0 && !sweep.shaded[2], 'Red should scatter farther than blue');
  assert.deepEqual(sweep.back, [0, 0, 0]);
  const cool = await inspect('view=diffusion&key=cool');
  assert.equal(cool.integral[0], 0, 'Skin emits red under a key with no red component');
  assert.ok(Math.abs(cool.integral[1] - 0.25) < 0.002 && Math.abs(cool.integral[2] - 0.5) < 0.002,
    'Skin diffusion changed the colour of the integrated light');
  const dry = await inspect('view=portrait&moisture=0');
  const wet = await inspect('view=portrait&moisture=1');
  for (const skin of [dry, wet]) {
    assert.ok(skin.summary.endsWith('1 draws · 1 textures'), 'Projected skin exceeded its draw or map budget');
  }
  assert.ok(wet.bright > dry.bright, 'A wet surface has no additional glints');
  assert.ok(wet.bright < 4400, 'Film highlights swamp the surface');
  for (const key of ['front', 'side']) for (const moisture of [0, 1]) {
    const motion = await inspect('view=translation&key=' + key + '&moisture=' + moisture);
    assert.ok(motion.mean < 0.1, 'One-pixel shift changed pore lighting');
    assert.ok(motion.halfPixel < 0.5, 'Pore lighting aliases during subpixel motion');
    assert.ok(motion.texture > 0.4, 'Relief disappeared');
  }
  const still = await inspect('view=match&spin=0');
  assert.ok(still.transition > 120 && still.transition < 500 && still.count > 1100,
    'Stationary mark lost antialiased contours');
  // Three complete turns in 50 ms end at the same angular position.
  const rapid = await inspect('view=match&spin=' + 6 * Math.PI);
  assert.ok(still.minimum < 60 && rapid.minimum > 100, 'Fast spin aliases to a static stamp');
  assert.ok(rapid.minimum < 185, 'Rotating stamp disappeared');
  const extreme = await inspect('view=match&spin=' + 12 * Math.PI);
  assert.ok(extreme.ripple < 0.8 && extreme.minimum < 185, 'Repeated edges in fast rotation');
  const phoneStill = await inspect('view=match&quality=medium&spin=0');
  const phoneRapid = await inspect('view=match&quality=medium&spin=' + 6 * Math.PI);
  assert.ok(Math.abs(phoneStill.count - still.count) < 100);
  assert.ok(phoneStill.transition > 110 && phoneStill.transition < 500);
  assert.ok(phoneRapid.minimum > 100 && phoneRapid.minimum < 185);
  assert.ok(phoneRapid.summary.endsWith('1 draws · 2 textures'));
  const compactStill = await inspect('view=match&quality=low&spin=0');
  const compactExtreme = await inspect('view=match&quality=low&spin=' + 12 * Math.PI);
  assert.ok(compactStill.summary.endsWith('1 draws · 0 textures'));
  assert.ok(Math.abs(compactStill.count - still.count) < 100);
  assert.ok(compactExtreme.ripple < 0.8 && compactExtreme.minimum > 100 && compactExtreme.minimum < 185,
    'Map-free spin cue disappeared or repeated');
  const left = await inspect('view=match&spin=-0.5');
  const right = await inspect('view=match&spin=0.5');
  assert.ok(left.count > 100 && right.count > 100);
  assert.ok(left.centre < 480 && right.centre > 620, 'Host ball print ignored simulation spin');
  const initial = await inspect('view=replay');
  const rotated = await inspect('view=replay&spin=0.75');
  assert.ok(initial.count > 100 && rotated.count > 100);
  assert.ok(rotated.centre > initial.centre + 80);
  for (const palette of ['blue', 'graphite']) {
    const { table, floor, shadow } = await inspect('view=court&palette=' + palette);
    assert.ok(shadow[1] > floor[1] * 0.4 && shadow[1] < floor[1] * 0.95);
    if (palette === 'blue') assert.ok(table[2] > floor[2] + 45);
    else assert.ok(floor[1] > table[1] + 35);
  }
} finally {
  await browser?.close();
  await server.close();
}
