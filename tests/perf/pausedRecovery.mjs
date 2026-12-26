import assert from 'node:assert/strict';

/** Exercise teardown with all three diagnostics in flight. Use only in Playwright. */
export async function recoverPaused(page, court, { width, height }, tick) {
  const control = await court.evaluateHandle(async canvas => {
    const { beginCaptureWindow, beginPassCapture, beginStreamCapture } = await import('/src/perf/index.ts');
    const gl = canvas.getContext('webgl2');
    const extension = gl.getExtension('WEBGL_lose_context');
    if (!extension) throw Error('Need WEBGL_lose_context to test restoration');
    const buffer = gl.bufferSubData;
    const texture = gl.texSubImage2D;
    const timing = beginCaptureWindow(canvas, 'desktop');
    const draws = beginPassCapture(canvas);
    const stream = beginStreamCapture(canvas);
    const during = (name, change) => new Promise((resolve, reject) => {
      const deadline = setTimeout(() => reject(Error('Missing ' + name)), 30000);
      canvas.addEventListener(name, () => {
        clearTimeout(deadline);
        resolve();
      }, { once: true });
      change();
    });
    return {
      async lose() {
        await during('webglcontextlost', () => extension.loseContext());
        return {
          interrupted: timing() === null && draws() === null && stream() === null,
          restoredMethods: gl.bufferSubData === buffer && gl.texSubImage2D === texture,
          withdrawn: canvas.ariaBusy === 'true' && !canvas.hasAttribute('data-presented'),
          tick: canvas.dataset.tick,
        };
      },
      async resume() {
        await during('webglcontextrestored', () => extension.restoreContext());
        return canvas.dataset.tick;
      },
    };
  });
  try {
    const report = await control.evaluate(c => c.lose());
    console.log('Interrupted diagnostics', report);
    assert.deepEqual(report, { interrupted: true, restoredMethods: true, withdrawn: true, tick });
    await page.setViewportSize({ width: height, height: width });
    assert.equal(await control.evaluate(c => c.resume()), tick);
    await page.waitForFunction(({ tick, width, height }) => {
      const c = document.querySelector('#app canvas[data-presented]');
      return c?.dataset.tick === tick && c.dataset.presented === tick && c.dataset.paused === 'true' &&
        c.ariaBusy !== 'true' && c.clientWidth === height && c.clientHeight === width &&
        Math.abs(c.width * width - c.height * height) <= Math.max(width, height);
    }, { tick, width, height }, { timeout: 60000 });
  } finally {
    await control.dispose();
  }
}
