import { test, expect } from 'vitest';
import type { StudioContext } from '../../src/contracts';
import { pausedShadows } from '../../src/perf/pause';

function fixture() {
  const map = { enabled: true, autoUpdate: true, needsUpdate: false };
  const render = { frame: 7 };
  const data = { paused: 'true', presented: '45' };
  const policy = pausedShadows({
    renderer: { shadowMap: map, info: { render } }, canvas: { dataset: data },
  } as unknown as StudioContext);
  return { map, render, data, policy };
}

test('waits for a submitted paused frame and restores dynamic geometry on the first live callback', () => {
  const { map, render, data, policy } = fixture();
  policy.frame(46, 0);
  policy.frame(46, 0);
  expect(map.autoUpdate).toBe(true);
  render.frame++;
  policy.frame(46, 0);
  expect(map.autoUpdate).toBe(true);
  data.presented = '46';
  policy.frame(46, 0);
  expect(map.autoUpdate).toBe(false);
  data.paused = 'false';
  policy.frame(46, 0);
  expect(map.autoUpdate).toBe(true);
});

test('external refresh, resize, restart and a previously frozen renderer retain their own settings', () => {
  const { map, render, policy } = fixture();
  for (const reset of [policy.clear, () => policy.frame(0, 0), () => policy.frame(45, 1/60)]) {
    policy.frame(45, 0);
    render.frame++;
    policy.frame(45, 0);
    expect(map.autoUpdate).toBe(false);
    map.needsUpdate = true;
    reset();
    expect(map.autoUpdate).toBe(true);
    expect(map.needsUpdate).toBe(true);
  }
  map.autoUpdate = false;
  policy.frame(45, 0);
  render.frame++;
  policy.frame(45, 0);
  policy.clear();
  expect(map.autoUpdate).toBe(false);
});
