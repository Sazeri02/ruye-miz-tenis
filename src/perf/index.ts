import { cullScenery } from './scenery';
import { pausedPalettes } from './pose';
import { captureStream } from './stream';
import { contactFallback } from './overload';
import { pausedShadows } from './pause';
import { capturePasses } from './passes';
import { meshResources } from './resource';
import { QualityController, presentationAdapter, type PresentationPort, type QualityTier } from './quality';
export * from './quality';
import type { Phase, StudioContext, StudioModule, StudioEvent } from '../contracts';

/** Presentation-only budgets. Never change simulation step size or skip engine inputs. */
export const budgets = {
  desktop: { fps: 60, cpuMs: 10, gpuMs: 13, simulationMs: 2, calls: 180, triangles: 850_000 },
  mobile: { fps: 30, cpuMs: 20, gpuMs: 26, simulationMs: 4, calls: 90, triangles: 260_000 },
} as const;

export type Target = keyof typeof budgets;

export interface Distribution {
  count: number;
  mean: number;
  p50: number;
  p95: number;
  p99: number;
  max: number;
}

// Recording is O(1). Allocate and sort only on explicit, off-frame inspection.
class Samples {
  private readonly data: Float64Array;
  private cursor = 0;
  private length = 0;

  constructor(capacity: number) {
    this.data = new Float64Array(capacity);
  }

  add(value: number) {
    if (!Number.isFinite(value) || value < 0) return;
    this.data[this.cursor] = value;
    this.cursor = (this.cursor + 1) % this.data.length;
    this.length = Math.min(this.length + 1, this.data.length);
  }

  summarize(): Distribution | null {
    const count = this.length;
    if (!count) return null;
    const sorted = this.data.slice(0, count).sort();
    const rank = (p: number) => sorted[Math.ceil(p * count) - 1]!;
    return {
      count, mean: sorted.reduce((a, b) => a + b, 0) / count,
      p50: rank(0.5), p95: rank(0.95), p99: rank(0.99), max: rank(1),
    };
  }

  above(limit: number) {
    let total = 0;
    for (let i = 0; i < this.length; i++) if (this.data[i]! > limit) total++;
    return total;
  }
}

export interface RenderCounters {
  render: { calls: number; triangles: number };
  memory: { geometries: number; textures: number };
}

/**
 * Caller owns requestAnimationFrame. Use one monotonically increasing clock
 * (performance.now) for all phases, and interrupt on visibility changes.
 */
export class FrameProfiler {
  private readonly intervals: Samples;
  private readonly submissions: Samples;
  private lastSubmission = NaN;
  private adapting = true;
  private readonly cpu: Samples;
  private readonly simulation: Samples;
  private readonly gpu: Samples;
  private readonly calls: Samples;
  private readonly triangles: Samples;
  private readonly geometries: Samples;
  private readonly textures: Samples;
  private serveCount = 0;
  private serveTick = 0;
  private serveTimestamp = 0;
  private previous = NaN;
  private readonly quality: QualityController;
  private started = NaN;

  constructor(target: Target = 'desktop', capacity = 600) {
    if (!Number.isSafeInteger(capacity) || capacity < 1 || capacity > 60_000) {
      throw new RangeError('Profiler capacity must be 1..60000');
    }
    this.target = target;
    this.quality = new QualityController(target === 'desktop' ? 'high' : 'balanced', budgets[target].fps);
    this.intervals = new Samples(capacity);
    this.submissions = new Samples(capacity);
    this.cpu = new Samples(capacity);
    this.simulation = new Samples(capacity);
    this.gpu = new Samples(capacity);
    this.calls = new Samples(capacity);
    this.triangles = new Samples(capacity);
    this.geometries = new Samples(capacity);
    this.textures = new Samples(capacity);
  }
  readonly target: Target;

  begin(now = performance.now()) {
    this.started = now;
  }

  /** Elapsed time for all fixed ticks in this frame, including boundary copies. */
  recordSimulation(ms: number) { this.simulation.add(ms); }

  /** Monotonic timestamp of a local serve event. No raw input history is retained. */
  recordEvent(event: StudioEvent, now = performance.now()) {
    if (event.kind !== 'serve' || event.side !== 0 || !Number.isFinite(now)) return;
    this.serveCount++;
    this.serveTick = event.tick;
    this.serveTimestamp = now;
  }

  /** O(1) diagnostic read without sorting or copying the frame history. */
  localServe() {
    return this.serveCount ? {
      count: this.serveCount, tick: this.serveTick, timestampMs: this.serveTimestamp,
    } : null;
  }

  /** GPU completions are asynchronous and have their own sample count. */
  recordGpu(ms: number) { this.gpu.add(ms); }

  end(info?: RenderCounters, now = performance.now()) {
    if (!Number.isFinite(this.started) || !Number.isFinite(now) || now < this.started) {
      this.interrupt();
      return;
    }
    this.sample(this.started, info);
    this.cpu.add(now - this.started);
    this.started = NaN;
  }

  /** Set submitted=false on update-only callbacks. Submission is not scanout. */
  sample(now: number, info?: RenderCounters, submitted = true, adapt = true) {
    if (now > this.previous) this.intervals.add(now - this.previous);
    this.previous = now;
    if (!adapt && this.adapting) {
      this.quality.interrupt();
      this.adapting = false;
    }
    if (!submitted) return;
    if (now > this.lastSubmission) {
      const delta = now - this.lastSubmission;
      this.submissions.add(delta);
      if (adapt && this.adapting) this.quality.observe(delta);
    }
    this.lastSubmission = now;
    this.adapting = adapt;
    if (info) {
      this.calls.add(info.render.calls);
      this.triangles.add(info.render.triangles);
      this.geometries.add(info.memory.geometries);
      this.textures.add(info.memory.textures);
    }
  }

  get preferContacts() { return this.quality.preferContacts; }
  get recommendedTier(): QualityTier { return this.quality.tier; }

  interrupt() {
    this.quality.interrupt();
    this.started = this.previous = this.lastSubmission = NaN;
  }

  report() {
    const budget = budgets[this.target];
    const intervalMs = this.intervals.summarize();
    const submittedIntervalMs = this.submissions.summarize();
    const period = 1000 / budget.fps;
    const cpuMs = this.cpu.summarize();
    const gpuMs = this.gpu.summarize();
    const simulationMs = this.simulation.summarize();
    const calls = this.calls.summarize();
    const triangles = this.triangles.summarize();
    const meets = (series: Distribution | null, limit: number) =>
      series === null ? null : series.p95 <= limit;
    return {
      target: this.target, preferContacts: this.preferContacts, recommendedTier: this.recommendedTier, budget, intervalMs,
      localServe: this.localServe(),
      callbacksPerSecond: intervalMs ? 1000 / intervalMs.mean : null,
      submittedIntervalMs,
      fps: submittedIntervalMs ? 1000 / submittedIntervalMs.mean : null,
      lateFrames: this.submissions.above(period * 1.5),
      stallsOver50ms: this.submissions.above(50),
      cpuMs, gpuMs, simulationMs, calls, triangles,
      geometries: this.geometries.summarize(), textures: this.textures.summarize(),
      meetsP95: {
        pacing: meets(submittedIntervalMs, period * 1.1), cpu: meets(cpuMs, budget.cpuMs),
        simulation: meets(simulationMs, budget.simulationMs), gpu: meets(gpuMs, budget.gpuMs),
        calls: meets(calls, budget.calls), triangles: meets(triangles, budget.triangles),
      },
    };
  }
}

export interface PerformanceModule extends StudioModule {
  readonly profiler: FrameProfiler;
  /** Optional host wiring after both modules have been created. Pass null to stop changes. */
  bindPresentation(port: PresentationPort | null, ceiling?: QualityTier): void;
  report(): ReturnType<FrameProfiler['report']>;
}

interface ActiveCapture {
  profiler: FrameProfiler;
  scene: StudioContext['scene'];
  renderer: StudioContext['renderer'];
  passes?: ReturnType<typeof capturePasses>;
  stream?: ReturnType<typeof captureStream>;
  invalidateShadows(): void;
  phase?: Phase;
  manual: boolean;
  window?: FrameProfiler;
}
const captures = new WeakMap<HTMLCanvasElement, ActiveCapture>();

/**
 * Begin a short diagnostic window on a running passive module. The returned
 * reader ends it. A discontinuity invalidates this window without clearing
 * the main profiler or changing its adaptive resolution history.
 */
export function beginCaptureWindow(canvas: HTMLCanvasElement, target: Target, capacity = 600) {
  const active = captures.get(canvas);
  if (!active || active.manual) throw Error('Expected a passive studio capture');
  if (active.window) throw Error('Already capturing this canvas');
  const windowProfiler = new FrameProfiler(target, capacity);
  active.window = windowProfiler;
  return () => {
    if (active.window !== windowProfiler) return null;
    active.window = undefined;
    return windowProfiler.report();
  };
}

/** Read only the current presentation policy, without sorting timing histories. */
export function readPresentationStatus(canvas: HTMLCanvasElement) {
  const active = captures.get(canvas);
  if (!active) return null;
  return {
    phase: active.phase, tier: active.profiler.recommendedTier,
    preferContacts: active.profiler.preferContacts, mapped: active.renderer.shadowMap.enabled,
  };
}

/** Call after editing a light or moving a caster while the simulation is paused. */
export function invalidatePausedShadows(canvas: HTMLCanvasElement) {
  const active = captures.get(canvas);
  if (!active) return;
  active.invalidateShadows();
  if (canvas.dataset?.paused === 'true' && !active.manual)
    canvas.dispatchEvent(new Event('studio:request-frame'));
}

/** Diagnostic volume only. Do not use instrumented callbacks for latency. */
export function beginStreamCapture(canvas: HTMLCanvasElement, compare = false) {
  const active = captures.get(canvas);
  if (!active || active.stream) throw Error('Unregistered canvas or stream capture already active');
  const stop = active.stream = captureStream(active.scene, active.renderer.getContext() as WebGL2RenderingContext, compare);
  return () => {
    if (active.stream !== stop) return null;
    active.stream = undefined;
    return stop();
  };
}

/** Start an opt-in pass census. Stop before taking timing measurements. */
export function beginPassCapture(canvas: HTMLCanvasElement) {
  const active = captures.get(canvas);
  if (!active || active.passes) throw Error('Unregistered canvas or pass capture already active');
  const stop = active.passes = capturePasses(active.renderer);
  return () => {
    if (active.passes !== stop) return null;
    active.passes = undefined;
    return stop();
  };
}

export function readLocalServe(canvas: HTMLCanvasElement) {
  return captures.get(canvas)?.profiler.localServe() ?? null;
}

export function readMeshResources(canvas: HTMLCanvasElement) {
  const scene = captures.get(canvas)?.scene;
  return scene ? meshResources(scene) : null;
}

/** Read an active studio capture from a diagnostic tool without a window global. */
export function readPerformance(canvas: HTMLCanvasElement) {
  return captures.get(canvas)?.profiler.report() ?? null;
}

/** Default passive mode reads the previous completed render before this frame draws.
 * For exact stage timing choose manual mode and bracket app work with begin/end.
 */
export function createModule(ctx: StudioContext, options: {
  target?: Target; manual?: boolean; capacity?: number;
} = {}): PerformanceModule {
  const profiler = new FrameProfiler(options.target, options.capacity);
  const shadows = pausedShadows(ctx);
  const palettes = pausedPalettes(ctx);
  const contacts = contactFallback(ctx);
  // undefined until the first bound frame, null for an incompatible scene.
  let releaseScenery: (() => void) | null | undefined;
  function releasePresentation() {
    shadows.clear();
    palettes.clear();
    contacts.restore();
    releaseScenery?.();
    releaseScenery = undefined;
  }
  const active: ActiveCapture = {
    profiler, renderer: ctx.renderer, scene: ctx.scene, manual: options.manual ?? false,
    invalidateShadows() { shadows.clear(); palettes.clear(); },
  };
  captures.set(ctx.canvas, active);
  const doc = ctx.canvas.ownerDocument;
  let lastRender = ctx.renderer.info.render.frame;
  let disposed = false;
  let applyTier: ReturnType<typeof presentationAdapter> | undefined;
  let batchStart = NaN;
  function interrupt() {
    releasePresentation();
    batchStart = NaN;
    active.window = undefined;
    active.stream?.();
    active.stream = undefined;
    active.passes?.();
    active.passes = undefined;
    profiler.interrupt();
    lastRender = ctx.renderer.info.render.frame;
  }
  doc.addEventListener('visibilitychange', interrupt);
  ctx.canvas.addEventListener('webglcontextlost', interrupt);
  ctx.canvas.addEventListener('webglcontextrestored', interrupt);
  return {
    profiler,
    report: () => profiler.report(),
    bindPresentation(port, ceiling = profiler.target === 'mobile' ? 'balanced' : 'high') {
      if (disposed) return;
      releasePresentation();
      applyTier = port ? presentationAdapter(port, ceiling) : undefined;
    },
    event(event) {
      if (!disposed && !doc.hidden) profiler.recordEvent(event);
    },
    input() {
      // First tick starts the batch. The app calls frame after all catch-up ticks.
      if (!disposed && !options.manual && !doc.hidden && Number.isNaN(batchStart)) {
        batchStart = performance.now();
      }
    },
    resize() {
      shadows.clear();
      palettes.clear();
      contacts.resize();
    },
    frame(state, dt) {
      if (disposed || options.manual || doc.hidden) return;
      const now = performance.now();
      if (Number.isFinite(batchStart)) {
        profiler.recordSimulation(now - batchStart);
        active.window?.recordSimulation(now - batchStart);
      }
      batchStart = NaN;
      active.phase = state.phase;
      const info = ctx.renderer.info;
      const completed = info.render.frame !== lastRender ? info : undefined;
      // Still frames have a different cost profile and should not change the
      // live budget. In particular do not resize the suspended picture.
      profiler.sample(now, completed, completed !== undefined, ctx.canvas.dataset?.paused !== 'true');
      active.window?.sample(now, completed, completed !== undefined);
      lastRender = info.render.frame;
      if (applyTier) {
        if (releaseScenery === undefined) releaseScenery = cullScenery(ctx) ?? null;
        contacts.frame(profiler.preferContacts, state.phase);
        shadows.frame(state.tick, dt);
        palettes.frame(state.tick, dt);
        applyTier(profiler.recommendedTier);
      }
    },
    dispose() {
      disposed = true;
      applyTier = undefined;
      if (captures.get(ctx.canvas)?.profiler === profiler) captures.delete(ctx.canvas);
      doc.removeEventListener('visibilitychange', interrupt);
      ctx.canvas.removeEventListener('webglcontextlost', interrupt);
      ctx.canvas.removeEventListener('webglcontextrestored', interrupt);
      interrupt();
    },
  };
}
export { GpuTimer } from './gpu';
export { batchStaticProps } from './batch';
export { tickProgress } from './progress';
