// Vite entry test. Supply deterministic V1 commands and animation timestamps.
// Native physics, pose updates, camera, draw calls and presentation are live.
const assert = require('node:assert/strict');
const { localURL, launch } = require('./browser.cjs');

async function wrap(page, pattern, factory) {
  await page.route(pattern, route => {
    const url = new URL(route.request().url());
    if (url.searchParams.has('qa-real')) return route.continue();
    url.searchParams.set('qa-real', '1');
    const from = JSON.stringify(url.href);
    return route.fulfill({ contentType: 'text/javascript',
      body: 'import * as real from ' + from + '; export * from ' + from + '; ' + factory });
  });
}

async function replay(page) {
  await wrap(page, /\/src\/controls\/index\.ts(?:\?.*)?$/, `
    export function createModule(ctx, options) {
      const controls = real.createModule(ctx, options)
      window.__court = ctx
      controls.input = (c, s) => {
        Object.assign(c, window.__command(s.tick))
      }
      return controls
    }`);
  await wrap(page, /\/src\/app\/loop\.ts(?:\?.*)?$/, `
    // Trajectories change with AI and physics. Select an actual low rally
    // pose with a second independent engine, never a post-point frame.
    import { loadEngine } from '/src/app/engine.ts'
    const scout = await loadEngine()
    const command = (tick, {aimZ, edge}) => ({
      moveX: 0, moveZ: 0, aimX: -.55, aimZ, power: .85, spin: .1,
      serve: tick === 0, swing: tick % 80 === edge
    })
    let target
    for (const [seed, aimZ, edge] of [[2, .5, 76], [0, 1, 46], [2, -.5, 6], [0, -.5, 16]]) {
      scout.reset(seed)
      for (let i = 0; i < 880; i++) {
        const {state} = scout.step(command(i, {aimZ, edge}))
        if (state.phase !== 'rally') break
        const y = state.players[0].paddle.y
        if (i > 140 && (!target || y < target.y)) target = {seed, aimZ, edge, tick: state.tick, y}
      }
    }
    if (!target) throw Error('no active return to inspect')
    window.__probe = target
    window.__command = tick => command(tick, target)
    export function createLoop(engine, modules) {
      const step = engine.step
      engine.step = input => {
        const result = step(input)
        window.__phase = result.state.phase
        return result
      }
      const loop = real.createLoop(engine, modules, target.seed)
      const advance = loop.advance
      let tick = 0
      window.__until = target.tick
      loop.advance = () => {
        const result = advance(Math.ceil(tick * 1e6 / 240) / 1000)
        if (result.tick !== tick || result.dropped) throw Error('non-consecutive replay')
        tick = Math.min(tick + 16, window.__until)
        return result
      }
      return loop
    }`);
}

async function sample(page, tick) {
  await page.evaluate(end => { window.__until = end; }, tick);
  await page.waitForFunction(t => Number(window.__court?.canvas.dataset.presented) === t, tick,
    { timeout: 120000 });
  return page.evaluate(() => {
    const { scene, camera, canvas } = window.__court;
    const vec = camera.position.clone();
    const screen = p => {
      const v = p.clone().project(camera);
      return [(1 + v.x) * canvas.clientWidth / 2, (1 - v.y) * canvas.clientHeight / 2];
    };
    const hand = scene.getObjectByName('athlete-0').getObjectByName('rightHand').getWorldPosition(vec.clone());
    const control = scene.getObjectByName('studio.animation.0').getObjectByName('RightHand')
      .getWorldPosition(vec.clone());
    const grip = scene.getObjectByName('Match paddle 0').localToWorld(vec.set(0, -.13, 0));
    const [hx, hy] = screen(hand), [gx, gy] = screen(grip);
    return { tick: Number(canvas.dataset.presented), phase: window.__phase, target: window.__probe,
      bladeY: scene.getObjectByName('Match paddle 0').position.y, hand: hand.toArray(), grip: grip.toArray(),
      controlMm: control.distanceTo(grip) * 1000, transferMm: control.distanceTo(hand) * 1000,
      errorMm: hand.distanceTo(grip) * 1000, gapPx: Math.hypot(hx - gx, hy - gy) };
  });
}

async function run() {
  const url = localURL(process.argv[2]);
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await replay(page);
    await page.goto(url);
    await page.waitForFunction(() => window.__probe, null, { timeout: 45000 });
    const result = await sample(page, await page.evaluate(() => window.__probe.tick));
    console.log(JSON.stringify(result));
    assert.deepEqual(errors, []);
    assert.equal(result.tick, result.target.tick);
    assert.equal(result.phase, 'rally');
    assert.ok(Math.abs(result.bladeY - result.target.y) < 1e-8, 'live pose differs from planned input');
    assert.ok(result.transferMm < 20, 'character palm drifts from control joint');
    assert.ok(result.controlMm < 20, 'control joint misses grip');
    assert.ok(result.errorMm < 20, 'near grip exceeds 20 mm');
  } finally {
    await browser.close();
  }
}

module.exports = { replay, sample };
if (require.main === module) run().catch(e => { console.error(e); process.exitCode = 1; });
