import { ACESFilmicToneMapping, PCFSoftShadowMap, SRGBColorSpace, Vector2 } from 'three';
import type { StudioContext, StudioModule } from '../contracts';
import { Optics } from './optics';
import { settings, viewport, type RenderOptions } from './settings';

export { framingFov } from './framing';
export type { RenderOptions, RenderTier } from './settings';

export interface RenderModule extends StudioModule {
  resize(width: number, height: number, pixelRatio: number): void;
  configure(options: RenderOptions): void;
  /** Called exactly once after all simulation and camera updates, in the app's animation loop. */
  present(): void;
  stats(): {
    width: number; height: number; hdr: boolean; samples: number;
    calls: number; triangles: number;
  };
  dispose(): void;
}

export function createModule(ctx: StudioContext, options: RenderOptions = {}): RenderModule {
  const { renderer, camera, scene, canvas } = ctx;
  const original = {
    tone: renderer.toneMapping, exposure: renderer.toneMappingExposure,
    space: renderer.outputColorSpace, shadows: renderer.shadowMap.enabled,
    shadowType: renderer.shadowMap.type, aspect: camera.aspect,
    size: renderer.getSize(new Vector2()), ratio: renderer.getPixelRatio(),
  };
  let size: [number, number, number] | undefined;
  let profile = settings(options);
  let optics: Optics | undefined;
  let disposed = false;
  let calls = 0, triangles = 0;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const limit = Math.min(renderer.capabilities.maxTextureSize, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
  const hasHDR = renderer.extensions.has('EXT_color_buffer_float');
  const supported: number[] = hasHDR
    ? Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES) ?? [])
    : [];
  const canvasSamples = gl.getParameter(gl.SAMPLES) as number;

  function resize(width: number, height: number, pixelRatio: number) {
    if (disposed) return;
    size = [width, height, pixelRatio];
    const v = viewport(width, height, pixelRatio, limit, profile);
    if (camera.aspect !== v.aspect) {
      camera.aspect = v.aspect;
      camera.updateProjectionMatrix();
    }
    if (canvas.width !== v.bufferWidth || canvas.height !== v.bufferHeight ||
        renderer.getPixelRatio() !== v.ratio) {
      renderer.setDrawingBufferSize(v.width, v.height, v.ratio);
    }
  }

  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = profile.exposure;
  renderer.shadowMap.type = PCFSoftShadowMap;
  renderer.shadowMap.enabled = profile.shadows;

  function configure(changes: RenderOptions) {
    if (disposed) return;
    const previous = profile;
    options = { ...options, ...changes };
    profile = settings(options);
    // Preserve the lighting rig's calibrated transfer, exposure and filtering
    // across performance adjustments. EV compensation is multiplicative.
    if (profile.exposure !== previous.exposure)
      renderer.toneMappingExposure *= profile.exposure / previous.exposure;
    if (changes.shadows !== undefined || profile.shadows !== previous.shadows)
      renderer.shadowMap.enabled = profile.shadows;
    const samples = Math.max(0, ...supported.filter(n => n <= profile.samples));
    const needsHDR = hasHDR && (profile.glare > 0 || samples > 0);
    if (!needsHDR || optics?.samples !== samples) {
      optics?.dispose();
      optics = needsHDR ? new Optics(samples) : undefined;
    }
    if (size) resize(...size);
  }

  function present() {
    if (disposed || gl.isContextLost()) return;
    const info = renderer.info;
    const reset = info.autoReset;
    if (reset) info.reset();
    const beforeCalls = info.render.calls, beforeTriangles = info.render.triangles;
    info.autoReset = false;
    try {
      if (optics) optics.render(renderer, scene, camera, profile.glare);
      else renderer.render(scene, camera);
      calls = info.render.calls - beforeCalls;
      triangles = info.render.triangles - beforeTriangles;
    } finally {
      info.autoReset = reset;
    }
  }

  function stats() {
    return {
      width: canvas.width, height: canvas.height, hdr: Boolean(optics),
      samples: optics?.samples ?? canvasSamples, calls, triangles,
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    optics?.dispose();
    optics = undefined;
    renderer.toneMapping = original.tone;
    renderer.toneMappingExposure = original.exposure;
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
  return { resize, configure, present, stats, dispose };
}
