import { FrameProfiler, readMeshResources, readPerformance, createModule } from '../../src/perf/index.ts';
import { WebGLRenderer } from 'three';

export async function measureGame(canvas, samples) {
  const steady = new FrameProfiler();
  const raf = () => new Promise(requestAnimationFrame);
  for (let i = 0; i < Math.min(30, samples); i++) await raf();
  const first = Number(canvas.dataset.tick);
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
  try {
    for (let i = 0; i <= samples; i++) {
      await raf();
      steady.sample(performance.now());
    }
    if (observer) collect(observer.takeRecords());
    const heapEnd = performance.memory?.usedJSHeapSize;
    const capture = readPerformance(canvas);
    if (!capture?.intervalMs || !capture.calls) throw Error('Missing active studio capture');
    const summary = steady.report();
    return {
      first, last: Number(canvas.dataset.tick), steady: summary.intervalMs,
      late: summary.lateFrames, startupInclusive: capture.intervalMs, calls: capture.calls,
      simulation: capture.simulationMs, longTasks,
      triangles: capture.triangles, resources: readMeshResources(canvas),
      textures: capture.textures, recommendedTier: capture.recommendedTier,
      buffer: [canvas.width, canvas.height],
      heapDeltaBytes: heapStart == null || heapEnd == null ? null : heapEnd - heapStart,
    };
  } finally {
    observer?.disconnect();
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
