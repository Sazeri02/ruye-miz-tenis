import { test, expect, vi } from 'vitest';
import type { InputCommand, Snapshot, StudioContext } from '../../src/contracts';
import { beginCaptureWindow, createModule, readPerformance } from '../../src/perf';

test('passive module times a whole catch-up batch, excludes pauses and releases its registration', () => {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const canvas = Object.assign(new EventTarget(), { ownerDocument: doc });
  const info = { render: { calls: 2, triangles: 300, frame: 0 }, memory: { textures: 0, geometries: 2 } };
  const ctx = { canvas, renderer: { info } } as unknown as StudioContext;
  const module = createModule(ctx);
  const clock = vi.spyOn(performance, 'now');
  const state = {} as Snapshot;
  const input = {} as InputCommand;
  try {
    clock.mockReturnValue(7);
    module.input!(input, state);
    clock.mockReturnValue(8);
    module.input!(input, state);
    clock.mockReturnValue(9);
    module.frame!(state, 0, 0);
    info.render.frame++;
    clock.mockReturnValue(25);
    module.frame!(state, 0, 0);
    module.input!(input, state);
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    clock.mockReturnValue(555);
    module.frame!(state, 0, 0);
    const r = readPerformance(ctx.canvas)!;
    expect(r.cpuMs).toBeNull();
    expect(r.simulationMs?.count).toBe(1);
    expect(r.simulationMs?.mean).toBe(2);
    expect(r.intervalMs?.max).toBe(16);
    expect(r.calls?.count).toBe(1);
    module.dispose!();
    expect(readPerformance(ctx.canvas)).toBeNull();
    module.frame!(state, 0, 0);
    expect(module.report().intervalMs?.count).toBe(1);
  } finally {
    clock.mockRestore();
    module.dispose!();
  }
});

test('isolates steady samples from startup without clearing adaptive history or stale windows', () => {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const canvas = Object.assign(new EventTarget(), { ownerDocument: doc });
  const info = { render: { calls: 400, triangles: 30, frame: 0 }, memory: { textures: 2, geometries: 3 } };
  const ctx = { canvas, renderer: { info } } as unknown as StudioContext;
  const module = createModule(ctx);
  const frame = () => { info.render.frame++; module.frame!({} as Snapshot, 0, 0); };
  frame();
  const finish = beginCaptureWindow(ctx.canvas, 'mobile');
  expect(() => beginCaptureWindow(ctx.canvas, 'desktop')).toThrow();
  info.render.calls = 4;
  frame();
  frame();
  const r = finish()!;
  expect(r.calls?.count).toBe(2);
  expect(r.calls?.max).toBe(4);
  expect(r.simulationMs).toBeNull();
  expect(module.report().calls?.max).toBe(400);
  expect(finish()).toBeNull();
  const interrupted = beginCaptureWindow(ctx.canvas, 'desktop');
  doc.dispatchEvent(new Event('visibilitychange'));
  const next = beginCaptureWindow(ctx.canvas, 'desktop');
  expect(interrupted()).toBeNull();
  frame();
  expect(next()?.calls?.count).toBe(1);
  module.dispose!();
  expect(() => beginCaptureWindow(ctx.canvas, 'desktop')).toThrow();
});

test('explicit changes invalidate paused maps and an interruption releases all instrumentation', async () => {
  const { beginPassCapture, invalidatePausedShadows } = await import('../../src/perf');
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const canvas = Object.assign(new EventTarget(), {
    ownerDocument: doc, dataset: { paused: 'true', presented: '100' },
  });
  const info = { render: { calls: 2, triangles: 30, frame: 9 }, memory: { textures: 2, geometries: 1 } };
  const shadowMap = { autoUpdate: true, enabled: true };
  const draw = vi.fn();
  const renderer = { info, shadowMap, renderBufferDirect: draw };
  const ctx = { canvas, renderer } as unknown as StudioContext;
  const monitor = createModule(ctx);
  const frame = () => monitor.frame!({ tick: 100 } as Snapshot, 0, 0);
  monitor.bindPresentation({ configure: vi.fn() });
  frame();
  info.render.frame++;
  frame();
  expect(shadowMap.autoUpdate).toBe(false);
  const refresh = vi.fn();
  canvas.addEventListener('studio:request-frame', refresh);
  invalidatePausedShadows(ctx.canvas);
  expect(refresh).toHaveBeenCalledTimes(1);
  frame();
  expect(shadowMap.autoUpdate).toBe(true);
  info.render.frame++;
  frame();
  expect(shadowMap.autoUpdate).toBe(false);
  const stop = beginPassCapture(ctx.canvas);
  expect(() => beginPassCapture(ctx.canvas)).toThrow();
  canvas.dispatchEvent(new Event('webglcontextlost'));
  expect(shadowMap.autoUpdate).toBe(true);
  expect(renderer.renderBufferDirect).toBe(draw);
  expect(stop()).toBeNull();
  canvas.dispatchEvent(new Event('webglcontextrestored'));
  frame();
  expect(shadowMap.autoUpdate).toBe(true);
  canvas.dataset.paused = 'false';
  invalidatePausedShadows(ctx.canvas);
  expect(refresh).toHaveBeenCalledTimes(1);
  monitor.dispose!();
  canvas.dataset.paused = 'true';
  invalidatePausedShadows(ctx.canvas);
  expect(refresh).toHaveBeenCalledTimes(1);
  expect(() => beginPassCapture(ctx.canvas)).toThrow();
});
