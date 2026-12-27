// Run against npm run dev after building WASM. Capture the existing camera
// through its unbundled module, preserving the original factory and exports.
const assert = require('node:assert/strict');
const { localURL, launch } = require('./browser.cjs');

async function observeCamera(page) {
  await page.route(/\/src\/broadcast\/index\.ts(?:\?.*)?$/, async route => {
    const original = new URL(route.request().url());
    if (original.searchParams.has('qa-camera')) return route.continue();
    original.searchParams.set('qa-camera', '1');
    const path = JSON.stringify(original.href);
    return route.fulfill({ contentType: 'text/javascript', body:
      'export * from ' + path + '; import {createModule as init} from ' + path +
      '; export function createModule(ctx) { window.__qaContext = ctx; return init(ctx) }' });
  });
}

async function frame(page) {
  return page.evaluate(() => {
    const { scene, camera, canvas } = window.__qaContext;
    const board = document.querySelector('[aria-label=Scoreboard]').getBoundingClientRect();
    const surface = canvas.getBoundingClientRect();
    const tick = Number(canvas.dataset.tick);
    const subjects = [];
    let shoeGap = Infinity, sampleCount = 0, overlaps = 0;
    const project = (object, name) => {
      const p = object.getWorldPosition(camera.position.clone()).project(camera);
      const x = surface.x + (p.x + 1) * surface.width / 2;
      const y = surface.y + (1 - p.y) * surface.height / 2;
      const gap = Math.hypot(Math.max(board.left - x, 0, x - board.right),
        Math.max(board.top - y, 0, y - board.bottom));
      const control = document.elementFromPoint(x, y)?.closest('.tt-touch button, .tt-touch-move');
      subjects.push({ name, x, y, gap, control: control?.textContent.trim(),
        clipped: Math.max(Math.abs(p.x), Math.abs(p.y), Math.abs(p.z)) > 1 });
    };
    for (const side of [0, 1]) {
      const root = scene.getObjectByName('athlete-' + side);
      for (const name of ['head', 'leftFoot', 'rightFoot', 'rightHand']) {
        project(root.getObjectByName(name), side + '/' + name);
      }
      project(scene.getObjectByName('Match paddle ' + side), side + '/blade');
      const mesh = root.getObjectByName('shoes');
      const point = camera.position.clone();
      for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).project(camera);
        const x = surface.x + (point.x + 1) * surface.width / 2;
        const y = surface.y + (1 - point.y) * surface.height / 2;
        const distance = Math.hypot(Math.max(board.left - x, 0, x - board.right),
          Math.max(board.top - y, 0, y - board.bottom));
        sampleCount++;
        if (!distance) overlaps++;
        shoeGap = Math.min(shoeGap, distance);
      }
    }
    project(scene.getObjectByName('Match ball'), 'ball');
    return { shoeGap, sampleCount, overlaps, subjects, tick, board: board.toJSON(), width: innerWidth, height: innerHeight };
  });
}

async function run() {
  const url = localURL(process.argv[2]);
  const browser = await launch();
  try {
    const errors = [];
    const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
    page.on('pageerror', error => errors.push(error.message));
    await observeCamera(page);
    await page.goto(url);
    await page.waitForFunction(() => Number(window.__qaContext?.canvas.dataset.tick) > 0, null,
      { timeout: 45000 }).catch(() => { throw Error('Requires the Vite dev server and broadcast module'); });
    const failures = [];
    for (const [width, height] of [[960, 540], [640, 360], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(w => window.__qaContext.canvas.clientWidth === w, width);
      const start = await frame(page);
      const move = width === 640 ? ['KeyA', 'KeyW'] : ['KeyD', 'KeyS'];
      for (const key of move) await page.keyboard.down(key);
      let end;
      try {
        await page.waitForFunction(n => Number(window.__qaContext.canvas.dataset.tick) >= n, start.tick + 96);
        end = await frame(page);
      } finally {
        for (const key of move) await page.keyboard.up(key);
      }
      for (const f of [start, end]) {
        const nearest = f.subjects.reduce((a, b) => a.gap < b.gap ? a : b);
        console.log({ width, height, tick: f.tick, nearest: nearest.name, gapPx: nearest.gap });
        console.log({ shoeGap: f.shoeGap, vertices: f.sampleCount, overlaps: f.overlaps });
        if (!f.sampleCount || !(f.shoeGap > 0)) failures.push({ width, tick: f.tick, overlap: f.overlaps });
        const board = f.board;
        assert.ok(board.width > 0 && board.height > 0 && board.x >= 0 && board.y >= 0 &&
          board.right <= width + 1 && board.bottom <= height + 1, 'scoreboard outside viewport');
        for (const s of f.subjects) {
          if (!Number.isFinite(s.gap) || s.clipped || s.gap === 0) failures.push({ width, tick: f.tick, ...s });
        }
      }
      if (width === 960) {
        const near = f => f.subjects.find(s => s.name === '0/head');
        assert.ok(Math.hypot(near(start).x - near(end).x, near(start).y - near(end).y) > 1,
          'movement produced no visible change');
      }
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(failures, []);
  } finally {
    await browser.close();
  }
}
module.exports = { observeCamera, frame };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
