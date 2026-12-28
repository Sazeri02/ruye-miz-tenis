import { ACESFilmicToneMapping, Color, PCFSoftShadowMap, SRGBColorSpace, Vector2 } from 'three';
import type { StudioContext, StudioModule } from '../contracts';
import type { StillId } from './temporal';
import { withBroadcastGrade } from './grade';
import { BroadcastLens } from './lens';
import { IncompleteTarget, Optics } from './optics';
import { commonSamples, requestedEV, requestedMinDpr, requestedOcclusion, requestedTier, settings, targetBytes, viewport, type RenderOptions, type RenderTier } from './settings';

export { framingFov, measureCourt } from './framing';
export type { RenderOptions, RenderTier } from './settings';

export type RenderFallback = 'no-hdr' | 'canvas-aa' | 'no-depth' | 'no-history' | 'no-glare' | 'incomplete-target' | null;

export interface RenderModule extends StudioModule {
  resize(width: number, height: number, pixelRatio: number): void;
  configure(options: RenderOptions): void;
  /** Called exactly once after all simulation and camera updates, in the app's animation loop. */
  present(stillId?: StillId): void;
  /** Notify the presenter of a scene edit outside the simulation, lens or venue settings. */
  invalidateStill(): void;
  stats(): {
    tier: RenderTier; width: number; height: number; hdr: boolean; samples: number;
    exposure: number; occlusion: number; fallback: RenderFallback; accumulated: number; targetBytes: number; calls: number; triangles: number;
  };
  dispose(): void;
}

const reports = new WeakMap<HTMLCanvasElement, RenderModule['stats']>();

/** Diagnostic snapshot only. No renderer or GPU handle escapes the owning module. */
export function readRenderStats(canvas: HTMLCanvasElement) {
  return reports.get(canvas)?.() ?? null;
}

export function createModule(ctx: StudioContext, options: RenderOptions = {}): RenderModule {
  const { renderer, camera, scene, canvas } = ctx;
  const search = canvas.ownerDocument.defaultView?.location.search ?? '';
  options = {
    ...options,
    broadcastLens: options.broadcastLens ?? (new URLSearchParams(search).get('renderLens') !== '0'),
    tier: options.tier ?? requestedTier(search),
    occlusion: options.occlusion ?? requestedOcclusion(search),
    exposureEV: options.exposureEV ?? requestedEV(search),
    minDpr: options.minDpr ?? requestedMinDpr(search),
  };
  const original = {
    clear: renderer.getClearColor(new Color()), alpha: renderer.getClearAlpha(),
    tone: renderer.toneMapping, exposure: renderer.toneMappingExposure,
    space: renderer.outputColorSpace, shadows: renderer.shadowMap.enabled,
    shadowType: renderer.shadowMap.type, aspect: camera.aspect,
    size: renderer.getSize(new Vector2()), ratio: renderer.getPixelRatio(),
  };
  let size: [number, number, number] | undefined;
  let profile = settings(options);
  let optics: Optics | undefined;
  let lens: BroadcastLens | undefined;
  let disposed = false;
  let fallback: RenderFallback = null;
  let depthRejected = false;
  let calls = 0, triangles = 0;
  let exposure = original.exposure;
  let pausedTick: number | undefined;
  function capabilities() {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    const limit = Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
    const hasHDR = renderer.extensions.has('EXT_color_buffer_float');
    const sampleCounts = (format: number): ArrayLike<number> =>
      hasHDR ? gl.getInternalformatParameter(gl.RENDERBUFFER, format, gl.SAMPLES) ?? [] : [];
    return {
      gl, limit, hasHDR,
      colorSamples: sampleCounts(gl.RGBA16F),
      depthSamples: sampleCounts(gl.DEPTH_COMPONENT24),
      canvasSamples: gl.getParameter(gl.SAMPLES) as number,
    };
  }
  let device = capabilities();

  function resize(width: number, height: number, pixelRatio: number) {
    if (disposed) return;
    size = [width, height, pixelRatio];
    const v = viewport(width, height, pixelRatio, device.limit, profile, optics?.samples);
    if (camera.aspect !== v.aspect) {
      camera.aspect = v.aspect;
      camera.updateProjectionMatrix();
    }
    if (canvas.width !== v.bufferWidth || canvas.height !== v.bufferHeight ||
        renderer.getPixelRatio() !== v.ratio) {
      // setDrawingBufferSize floors the scaled dimensions. Never submit a zero-sized target.
      if (v.width * v.ratio < 1 || v.height * v.ratio < 1)
        renderer.setDrawingBufferSize(v.bufferWidth, v.bufferHeight, 1);
      else renderer.setDrawingBufferSize(v.width, v.height, v.ratio);
    }
  }

  const defaultClear = original.alpha === 1 && original.clear.getHex() === 0;
  if (defaultClear) renderer.setClearColor(0x182236, 1);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.enabled = profile.shadows;

  function configure(changes: RenderOptions) {
    if (disposed) return;
    const previous = profile;
    options = { ...options, ...changes };
    profile = settings(options);
    if (changes.shadows !== undefined || profile.shadows !== previous.shadows)
      renderer.shadowMap.enabled = profile.shadows;
    const { colorSamples, depthSamples, canvasSamples, hasHDR } = device;
    const samples = commonSamples(profile.samples, colorSamples, depthSamples);
    const preserveCanvasAA = profile.samples > 0 && samples === 0 && canvasSamples > 0;
    const requested = profile.glare > 0 || profile.smoothing > 0 ||
      profile.samples > canvasSamples || profile.temporal || profile.occlusion > 0;
    if (fallback !== 'incomplete-target') {
      fallback = !requested ? null : !hasHDR ? 'no-hdr' : preserveCanvasAA ? 'canvas-aa' : null;
    }
    const needsHDR = !fallback && requested;
    if (needsHDR && profile.broadcastLens) {
      lens ??= new BroadcastLens(canvas.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)'));
    } else lens = undefined;
    const depth = (profile.occlusion > 0 || !!lens?.directed(camera)) && !depthRejected;
    if (!needsHDR || optics?.samples !== samples || optics.depth !== depth) {
      optics?.dispose();
      optics = needsHDR ? new Optics(samples, depth) : undefined;
    }
    if (profile.occlusion !== previous.occlusion) optics?.releaseHistory();
    if (profile.glare === 0 && previous.glare > 0) optics?.releaseGlare();
    if (size) resize(...size);
  }

  // A repeated tick while a match is running does not imply a static scene.
  // Require both the host pause signal and the paused simulation's zero delta.
  const frame: NonNullable<StudioModule['frame']> = (state, dt) => {
    lens?.frame(state.ball.position, state.tick, dt);
    pausedTick = dt === 0 && canvas.dataset.paused === 'true' ? state.tick : undefined;
  };

  function captureId(stillId?: StillId) {
    if (stillId !== undefined) return profile.temporal ? stillId : undefined;
    if (!profile.pausedAA || pausedTick === undefined || canvas.dataset.paused !== 'true') return;
    return 'pause-' + pausedTick;
  }

  function present(stillId?: StillId) {
    if (disposed || device.gl.isContextLost()) return;
    withBroadcastGrade(renderer, submit, stillId);
  }

  function submit(stillId?: StillId) {
    // The director runs after frame(). Enable depth only once it has
    // supplied an actual shot. Standalone renders retain their existing path.
    const shot = lens?.directed(camera) ? lens : undefined;
    if (shot && optics && !optics.depth && !depthRejected) configure({});
    const info = renderer.info;
    const reset = info.autoReset;
    if (reset) info.reset();
    const beforeCalls = info.render.calls, beforeTriangles = info.render.triangles;
    // The venue can set a new baseline after module creation or between shots.
    // Only compensate for this draw, including the HDR highlight threshold.
    const baseline = renderer.toneMappingExposure;
    exposure = baseline * profile.exposure;
    renderer.toneMappingExposure = exposure;
    info.autoReset = false;
    try {
      while (optics && !device.gl.isContextLost()) {
        try {
          optics.render(renderer, scene, camera, profile, captureId(stillId), shot);
          break;
        } catch (error) {
          if (!(error instanceof IncompleteTarget)) throw error;
          const { depth, samples } = optics;
          optics.dispose();
          if (error.contactDepth && depth) {
            // Optional depth sampling failed. Retain HDR and AA, and do
            // not probe this format again until context restoration.
            depthRejected = true;
            optics = new Optics(samples, false);
            continue;
          }
          optics = undefined;
          fallback = 'incomplete-target';
        }
      }
      if (!optics && !device.gl.isContextLost()) renderer.render(scene, camera);
      calls = info.render.calls - beforeCalls;
      triangles = info.render.triangles - beforeTriangles;
    } finally {
      renderer.toneMappingExposure = baseline;
      info.autoReset = reset;
    }
  }

  function currentFallback(): RenderFallback {
    if (!optics) return fallback;
    if (depthRejected && (profile.occlusion > 0 || lens?.directed(camera))) return 'no-depth';
    if (optics.holdingWithoutHistory) return 'no-history';
    if (optics.glareRejected && profile.glare > 0) return 'no-glare';
    return null;
  }

  function stats() {
    return {
      tier: profile.tier, exposure, occlusion: optics?.depth ? profile.occlusion : 0,
      fallback: currentFallback(),
      width: canvas.width, height: canvas.height, hdr: Boolean(optics),
      samples: optics?.samples ?? device.canvasSamples, calls, triangles,
      accumulated: optics?.accumulated ?? 0,
      targetBytes: optics ? targetBytes(canvas.width, canvas.height, optics.samples, profile.glare > 0 && !optics.glareRejected, optics.accumulated > 0) : 0,
    };
  }

  // Release Three listeners while the old context is lost. Running their delete
  // callbacks against a restored context would submit foreign WebGL handles.
  const savedClear = new Color();
  let savedAlpha = 1;
  function lost() {
    renderer.getClearColor(savedClear);
    savedAlpha = renderer.getClearAlpha();
    optics?.dispose();
    optics = undefined;
    lens?.reset();
    calls = triangles = 0;
  }

  function restore() {
    fallback = null;
    depthRejected = false;
    device = capabilities();
    renderer.setClearColor(savedClear, savedAlpha);
    configure({});
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (reports.get(canvas) === stats) reports.delete(canvas);
    canvas.removeEventListener('webglcontextlost', lost);
    canvas.removeEventListener('webglcontextrestored', restore);
    optics?.dispose();
    optics = undefined;
    if (defaultClear) renderer.setClearColor(original.clear, original.alpha);
    renderer.toneMapping = original.tone;
    renderer.outputColorSpace = original.space;
    renderer.shadowMap.enabled = original.shadows;
    renderer.shadowMap.type = original.shadowType;
    if (size) {
      renderer.setDrawingBufferSize(original.size.x, original.size.y, original.ratio);
      camera.aspect = original.aspect;
      camera.updateProjectionMatrix();
    }
  }

  configure({});
  reports.set(canvas, stats);
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restore);
  return { frame, resize, configure, present, stats, dispose, invalidateStill: () => optics?.releaseHistory() };
}
