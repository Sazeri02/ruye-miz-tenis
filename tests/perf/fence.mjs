import { freshness } from './freshness.mjs';
import assert from 'node:assert/strict';
import { measureKeyboardServe } from './serve.mjs';

/**
 * Fault injection only. Hold the existing zero-timeout WebGL fence across
 * several polls. The host can still consume the real keyboard command and
 * execute real WASM ticks. Never modify the game's clock or canvas markers.
 */
export async function checkDeferredServe(page, polls) {
  assert.ok(Number.isInteger(polls) && polls >= 3 && polls <= 8,
    'PERF_HELD_POLLS should be an integer from 3 through 8');
  const control = await page.evaluateHandle(limit => {
    const canvas = document.querySelector('#app canvas[data-tick][data-presented]');
    const gl = canvas.getContext('webgl2');
    const own = Object.getOwnPropertyDescriptor(gl, 'clientWaitSync');
    const wait = gl.clientWaitSync;
    const held = [];
    let armed = false;
    const arm = e => {
      if (e.code === 'Space' && e.isTrusted) armed = true;
    };
    Object.defineProperty(gl, 'clientWaitSync', {
      configurable: true,
      value(sync, flags, timeout) {
        if (armed && held.length < limit && flags === 0 && timeout === 0) {
          held.push({ now: performance.now(), tick: Number(canvas.dataset.tick), submitted: Number(canvas.dataset.presented) });
          return gl.TIMEOUT_EXPIRED;
        }
        return wait.call(gl, sync, flags, timeout);
      },
    });
    window.addEventListener('keyup', arm, true);
    return {
      held,
      dispose() {
        window.removeEventListener('keyup', arm, true);
        if (own) Object.defineProperty(gl, 'clientWaitSync', own);
        else delete gl.clientWaitSync;
      },
    };
  }, polls);
  try {
    const result = await measureKeyboardServe(page);
    const held = await control.evaluate(c => c.held);
    console.log('Injected fence delay, excluded from benchmarks', held);
    assert.equal(held.length, polls);
    const stamps = freshness();
    for (const row of held) stamps.sample(row.now, row.tick, row.submitted);
    const frozen = stamps.report();
    console.log('Stale presentation under hold', frozen);
    assert.ok(frozen.trailingMs > 0 && frozen.maxBehindTicks > 0 && frozen.staleUpdates > 0);
    assert.ok(held.every(row => row.submitted === held[0].submitted));
    assert.ok(held[0].submitted < result.event.tick, 'Serve was already submitted before the delay');
    assert.ok(held.at(-1).tick >= result.event.tick, 'No serve during held fence');
    assert.ok(result.submittedTick >= held.at(-1).tick, 'Accepted an update without a new submission');
  } finally {
    await control.evaluate(c => c.dispose());
    await control.dispose();
  }
}
