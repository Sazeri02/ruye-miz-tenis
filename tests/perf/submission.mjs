import { readLocalServe } from '../../src/perf/index.ts';

// Start before releasing the input. Polling from a later Playwright call can miss
// the first submission entirely. Mutation delivery runs after the host callback,
// so this is an upper bound on CPU submission, never a GPU or scanout timestamp.
export function observeServe(canvas) {
  const before = readLocalServe(canvas)?.count ?? 0;
  const firstTick = Number(canvas.dataset.tick);
  if (!Number.isSafeInteger(firstTick) || !canvas.hasAttribute('data-presented'))
    throw Error('Serve capture requires an active host with presentation markers');
  let first;
  let interrupted = document.hidden || canvas.dataset.paused === 'true';
  const stop = () => { interrupted = true; };
  const observer = new MutationObserver(records => {
    const submittedAt = performance.now();
    if (records.some(r => r.attributeName === 'data-paused') ||
        !canvas.hasAttribute('data-presented') || Number(canvas.dataset.tick) < firstTick) stop();
    if (first || interrupted || !records.some(r => r.attributeName === 'data-presented')) return;
    const event = readLocalServe(canvas);
    if (!event || event.count <= before) return;
    const submittedTick = Number(canvas.dataset.presented);
    const simulatedTick = Number(canvas.dataset.tick);
    if (event.count !== before + 1 || !Number.isSafeInteger(submittedTick) ||
        !Number.isSafeInteger(simulatedTick) || submittedTick > simulatedTick) return stop();
    if (submittedTick < event.tick) return;
    first = {
      event, simulatedTick, submittedTick, submittedAt,
      engineToSubmissionMs: submittedAt - event.timestampMs,
    };
  });
  observer.observe(canvas, { attributes: true, attributeFilter: ['data-presented', 'data-paused', 'data-tick'] });
  document.addEventListener('visibilitychange', stop);
  canvas.addEventListener('webglcontextlost', stop);
  return {
    async result() {
      for (let i = 0; i < 12 && !first && !interrupted; i++) await new Promise(requestAnimationFrame);
      if (interrupted) throw Error('Discontinuous serve capture');
      return first ?? null;
    },
    dispose() {
      observer.disconnect();
      document.removeEventListener('visibilitychange', stop);
      canvas.removeEventListener('webglcontextlost', stop);
    },
  };
}
