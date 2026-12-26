import { test, expect, vi } from 'vitest';
import { GpuTimer } from '../../src/perf';

function fake(enabled = true) {
  const state = { lost: false, active: false, available: false, disjoint: false };
  const gl = {
    QUERY_RESULT_AVAILABLE: 1, QUERY_RESULT: 2, CURRENT_QUERY: 3,
    getExtension: () => enabled ? { TIME_ELAPSED_EXT: 4, GPU_DISJOINT_EXT: 5 } : null,
    createQuery: vi.fn(() => ({})), deleteQuery: vi.fn(),
    isContextLost: () => state.lost, getParameter: () => state.disjoint,
    getQuery: () => state.active, beginQuery: vi.fn(), endQuery: vi.fn(),
    getQueryParameter: vi.fn((_: object, param: number) => {
      if (param === 1) return state.available;
      if (!state.available) throw Error('blocking result read');
      return 1_500_000;
    }),
  };
  const deliver = vi.fn();
  const timer = new GpuTimer(gl as unknown as WebGL2RenderingContext, deliver, 2);
  return { gl, state, timer, deliver };
}

test('bounded asynchronous queue backs off, reads available values once in ms and reuses slots', () => {
  const { gl, state, timer, deliver } = fake();
  for (let i = 0; i < 2; i++) {
    expect(timer.begin()).toBe(true);
    timer.end();
  }
  expect(timer.begin()).toBe(false);
  expect(timer.skipped).toBe(1);
  expect(deliver).not.toHaveBeenCalled();
  state.available = true;
  expect(timer.begin()).toBe(true);
  expect(deliver.mock.calls).toEqual([[1.5], [1.5]]);
  expect(gl.createQuery).toHaveBeenCalledTimes(2);
  timer.dispose();
  timer.dispose();
  expect(gl.endQuery).toHaveBeenCalledTimes(3);
  expect(gl.deleteQuery).toHaveBeenCalledTimes(2);
  expect(timer.begin()).toBe(false);
});

test('does not interfere with external queries or emit disjoint/context-lost results', () => {
  const { gl, state, timer, deliver } = fake();
  state.active = true;
  expect(timer.begin()).toBe(false);
  timer.end();
  expect(gl.endQuery).not.toHaveBeenCalled();
  state.active = false;
  timer.begin();
  timer.end();
  state.disjoint = state.available = true;
  timer.poll();
  expect(timer.invalidated).toBe(1);
  state.disjoint = false;
  timer.begin();
  state.lost = true;
  timer.end();
  expect(timer.invalidated).toBe(2);
  expect(timer.supported).toBe(false);
  expect(deliver).not.toHaveBeenCalled();
});

test('unsupported extension no-ops without allocating WebGL queries', () => {
  const { gl, timer } = fake(false);
  expect(timer.begin()).toBe(false);
  expect(timer.supported).toBe(false);
  expect(gl.createQuery).not.toHaveBeenCalled();
  timer.dispose();
});
