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
