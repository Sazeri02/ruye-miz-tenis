// Observe the release module boundary, without changing input values, packet
// bytes, initialization options or application code on disk.
const assert = require('node:assert/strict');
const { launch, localURL } = require('./browser.cjs');

async function observe(page) {
  await page.addInitScript(() => {
    const pad = { index: 0, connected: true, id: 'QA standard', mapping: 'standard',
      axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    Object.defineProperty(navigator, 'getGamepads', { value: () => pad.connected ? [pad] : [] });
    window.__qa = { pad, log: [], release: null };
    addEventListener('keyup', e => {
      if (e.code === 'Space') window.__qa.release = { at: e.timeStamp, received: performance.now() };
    }, true);
  });
  await page.route(/\/wasm\/studio\.mjs(?:\?.*)?$/, async route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('qa-original')) return route.continue();
    url.searchParams.set('qa-original', '1');
    const body = [
      'import init from ' + JSON.stringify(url.href),
      'export default async (...args) => {',
      '  const mod = await init(...args)',
      '  const step = mod._tt_step',
      '  mod._tt_step = (...input) => {',
      '    const ptr = step(...input)',
      '    const state = mod.HEAPF64.subarray(ptr/8, ptr/8 + 39)',
      '    const log = window.__qa.log',
      '    const events = Array.from({length: state[38]}, (_, i) => {',
      '      const start = ptr/8 + 39 + i*7',
      '      return Array.from(mod.HEAPF64.subarray(start, start+3))',
      '    })',
      '    log.push({ time: performance.now(), input, tick: state[2], phase: state[3], server: state[4],',
      '               score: [state[5], state[6]], games: [state[7], state[8]],',
      '               x: state[18], ball: Array.from(state.slice(9, 12)), events })',
      '    if (log.length > 4096) log.splice(0, 1024)',
      '    return ptr',
      '  }',
      '  return mod',
      '}'
    ].join('\n');
    return route.fulfill({ contentType: 'text/javascript', body });
  });
}

async function run() {
  const target = localURL(process.argv[2]);
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 512, height: 288 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await observe(page);
    await page.goto(target);
    await page.bringToFront();
    await page.waitForFunction(() => window.__qa.log.length > 0, null, { timeout: 30000 });
    const latest = () => page.evaluate(() => window.__qa.log.at(-1));
    async function sample(label, count = 12) {
      const before = await latest();
      await page.waitForFunction(n => window.__qa.log.at(-1).tick >= n, before.tick + count,
        { timeout: 30000 });
      const rows = await page.evaluate(start => window.__qa.log.filter(s => s.tick > start), before.tick);
      for (const [index, row] of rows.entries()) {
        assert.equal(row.tick, before.tick + index + 1);
        assert.equal(row.input.length, 8);
        assert.ok(row.input.every((v, i) => Number.isFinite(v) && Math.abs(v) <= 1 &&
          (i !== 4 || v >= 0) && (i < 6 || v === 0 || v === 1)));
      }
      const last = rows.at(-1);
      console.log(JSON.stringify({ label, tick: last.tick, x: last.x, move: last.input[0],
        aim: last.input[2], phase: last.phase, server: last.server }));
      return rows;
    }
    const neutral = rows => {
      assert.ok(rows.slice(-4).every(({ input }) => !input[0] && !input[2] && !input[6] && !input[7]),
        'stuck motion, aim or strike');
    };
    const initial = await latest();
    await page.keyboard.down('KeyD');
    const keys = await sample('keyboard-right', 32);
    assert.ok(keys.some(row => row.input[0] > .5), 'keyboard direction did not reach WASM');
    await page.evaluate(() => dispatchEvent(new Event('blur')));
    neutral(await sample('blur'));
    await page.keyboard.up('KeyD');
    await page.evaluate(() => dispatchEvent(new Event('focus')));
    neutral(await sample('resume'));
    await page.evaluate(() => { window.__qa.pad.axes = [-1, 0, .9, 0]; });
    const pad = await sample('pad-left-aim-right', 32);
    assert.ok(pad.some(row => row.input[0] < -.5 && row.input[2] > .5), 'gamepad axes not independent');
    await page.evaluate(() => { window.__qa.pad.connected = false; });
    neutral(await sample('disconnect'));
    await page.keyboard.down('ArrowLeft');
    const aim = await sample('keyboard-aim');
    await page.keyboard.up('ArrowLeft');
    assert.ok(aim.some(row => row.input[2] < -.5), 'aim did not reach WASM');
    neutral(await sample('release'));
    if (process.argv.includes('--serve')) {
      const ready = await latest();
      assert.ok(ready.phase === 0 && ready.server === 0, 'requires a human opening serve');
      await page.keyboard.press('Space');
      await sample('serve', 24);
      const rows = await page.evaluate(start => window.__qa.log.filter(s => s.tick > start), ready.tick);
      const release = await page.evaluate(() => window.__qa.release);
      assert.ok(release, 'no Space release');
      const next = rows.find(row => row.time >= release.received);
      assert.ok(next, 'no tick after release');
      console.log(JSON.stringify({ dispatchDelayMs: release.received - release.at,
        releaseToPollMs: next.time - release.at, serveTicks: rows.filter(row => row.input[7]).length }));
      assert.equal(rows.filter(row => row.input[7] === 1).length, 1, 'expected one service input');
      assert.ok(rows.some(row => row.phase === 1), 'serve did not start rally');
    }
    assert.deepEqual(errors, []);
    assert.ok(keys.some(row => row.x > initial.x + .001), 'WASM did not move the player right');
    assert.ok(pad.at(-1).x < pad[0].x, 'WASM did not move the player left');
  } finally {
    await browser.close();
  }
}

module.exports = { observe };
if (require.main === module) run().catch(error => { console.error(error); process.exitCode = 1; });
