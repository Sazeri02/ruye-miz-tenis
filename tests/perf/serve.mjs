import assert from 'node:assert/strict';

/**
 * Requires an unpaused fixture with the near player serving via Space release.
 * Measure delivery through the real controls module, not physical key or scanout latency.
 */
export async function measureKeyboardServe(page) {
  const capture = await page.evaluateHandle(async () => {
    const { observeServe } = await import('/tests/perf/submission.mjs');
    const watch = observeServe(document.querySelector('#app canvas[data-tick]'));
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
        const result = await watch.result();
        if (!result) return { release, delivery, event: null };
        return {
          ...result, release, delivery,
          queueMs: delivery - release,
          deliveryToEngineMs: result.event.timestampMs - delivery,
          releaseToEngineMs: result.event.timestampMs - release,
          releaseToSubmissionMs: result.submittedAt - release,
        };
      },
      dispose() {
        window.removeEventListener('keyup', onRelease, true);
        watch.dispose();
      },
    };
  });
  try {
    await page.keyboard.press('Space');
    const result = await capture.evaluate(c => c.result());
    console.log('Keyboard serve', result);
    assert.ok(Number.isFinite(result.release), 'Space release did not reach the page');
    assert.ok(result.event, 'No submitted local serve within twelve callbacks');
    assert.ok(result.submittedTick >= result.event.tick && result.simulatedTick >= result.submittedTick);
    assert.ok(result.releaseToSubmissionMs >= result.releaseToEngineMs);
    assert.ok(result.deliveryToEngineMs >= 0, 'Serve event preceded Space release');
    return result;
  } finally {
    await capture.evaluate(c => c.dispose());
    await capture.dispose();
  }
}
