import assert from 'node:assert/strict';

/**
 * Requires an unpaused fixture with the near player serving via Space release.
 * Measure delivery through the real controls module, not physical key or scanout latency.
 */
export async function measureKeyboardServe(page) {
  const capture = await page.evaluateHandle(async () => {
    const { readPerformance } = await import('/src/perf/index.ts');
    const canvas = document.querySelector('#app canvas[data-tick]');
    const read = () => readPerformance(canvas)?.localServe;
    const before = read()?.count ?? 0;
    let release;
    let delivery;
    const onRelease = e => {
      if (e.code !== 'Space' || !e.isTrusted) return;
      release = e.timeStamp;
      delivery = performance.now();
    };
    window.addEventListener('keyup', onRelease, true);
    return {
      async result() {
        for (let i = 0; i < 12; i++) {
          await new Promise(requestAnimationFrame);
          const event = read();
          if (event && event.count > before) {
            return {
              release, delivery, event, displayedTick: Number(canvas.dataset.tick),
              queueMs: delivery - release,
              deliveryToEngineMs: event.timestampMs - delivery,
              releaseToEngineMs: event.timestampMs - release,
            };
          }
        }
        return { release, delivery, event: null };
      },
      dispose() { window.removeEventListener('keyup', onRelease, true); },
    };
  });
  try {
    await page.keyboard.press('Space');
    const result = await capture.evaluate(c => c.result());
    console.log('Keyboard serve', result);
    assert.ok(Number.isFinite(result.release), 'Space release did not reach the page');
    assert.ok(result.event, 'No local serve event within twelve callbacks');
    assert.ok(result.displayedTick >= result.event.tick);
    assert.ok(result.deliveryToEngineMs >= 0, 'Serve event preceded Space release');
    return result;
  } finally {
    await capture.evaluate(c => c.dispose());
    await capture.dispose();
  }
}
