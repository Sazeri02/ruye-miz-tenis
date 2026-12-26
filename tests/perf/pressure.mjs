import { freshness } from './freshness.mjs';
import { beginCaptureWindow, FrameProfiler, tickProgress, readMeshResources, readPerformance, createModule } from '../../src/perf/index.ts';
import { assess } from './verdict.ts';
import { WebGLRenderer } from 'three';

export async function measureGame(canvas, samples, target) {
  const steady = new FrameProfiler(target);
  const raf = () => new Promise(requestAnimationFrame);
  for (let i = 0; i < Math.min(30, samples); i++) await raf();
  const firstMs = await raf();
  const first = Number(canvas.dataset.tick);
  const stamps = freshness();
  const start = performance.now();
  steady.sample(start);
  stamps.sample(start, first, Number(canvas.dataset.presented));
  let lastMs = firstMs;
  let last = first;
  let maxBatch = 0;
  let invalidated = document.hidden || canvas.dataset.paused === 'true';
  const invalidate = () => { invalidated = true; };
  document.addEventListener('visibilitychange', invalidate);
  canvas.addEventListener('webglcontextlost', invalidate);
  const heapStart = performance.memory?.usedJSHeapSize;
  const longTasks = PerformanceObserver.supportedEntryTypes.includes('longtask')
    ? { count: 0, totalMs: 0, maxMs: 0 } : null;
  function collect(entries) {
    for (const task of entries) {
      longTasks.count++;
      longTasks.totalMs += task.duration;
      longTasks.maxMs = Math.max(longTasks.maxMs, task.duration);
    }
  }
  const observer = longTasks && new PerformanceObserver(list => collect(list.getEntries()));
  observer?.observe({ type: 'longtask' });
  const finish = beginCaptureWindow(canvas, target, samples);
  try {
    for (let i = 0; i < samples; i++) {
      lastMs = await raf();
      const now = performance.now();
      steady.sample(now);
      const current = Number(canvas.dataset.tick);
      stamps.sample(now, current, Number(canvas.dataset.presented));
      if (current < last || canvas.dataset.paused === 'true') invalidated = true;
      maxBatch = Math.max(maxBatch, current - last);
      last = current;
    }
    if (invalidated) throw Error('Discontinuous session during performance capture');
    if (observer) collect(observer.takeRecords());
    const heapEnd = performance.memory?.usedJSHeapSize;
    const window = finish();
    if (!window) throw Error('Interrupted app window');
    const capture = readPerformance(canvas);
    if (!capture?.intervalMs || !capture.calls) throw Error('Missing active studio capture');
    const summary = steady.report();
    const observed = {
      first, last, maxBatch, progress: tickProgress(firstMs, first, lastMs, last), steady: summary.intervalMs,
      freshness: stamps.report(), submitted: window.submittedIntervalMs, late: window.lateFrames,
      callbackLate: summary.lateFrames, startupInclusive: capture.intervalMs, calls: window.calls,
      simulation: window.simulationMs, longTasks,
      triangles: window.triangles, resources: readMeshResources(canvas),
      textures: window.textures, recommendedTier: capture.recommendedTier,
      buffer: [canvas.width, canvas.height],
      heapDeltaBytes: heapStart == null || heapEnd == null ? null : heapEnd - heapStart,
    };
    return { ...observed, verdict: assess(target, observed) };
  } finally {
    finish();
    observer?.disconnect();
    document.removeEventListener('visibilitychange', invalidate);
    canvas.removeEventListener('webglcontextlost', invalidate);
  }
}

// Keep one context and DOM node so detached listener or registration counts are meaningful.
export function lifecycleControl() {
  const renderer = new WebGLRenderer();
  const canvas = renderer.domElement;
  const ctx = { canvas, renderer };
  return {
    cycle(count) {
      let last;
      for (let i = 0; i < count; i++) {
        const module = createModule(ctx);
        for (let j = 0; j < 1200; j++) module.profiler.sample(j * 16, renderer.info);
        if (i === count - 1) last = module.report().intervalMs.count;
        module.dispose();
        if (readPerformance(canvas)) throw Error('Disposed capture retained');
      }
      return last;
    },
    dispose() { renderer.dispose(); },
  };
}
