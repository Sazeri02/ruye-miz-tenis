export type RenderTier = 'low' | 'medium' | 'high';

export interface RenderOptions {
  tier?: RenderTier;
  /** Stops relative to the arena's reference exposure. +1 doubles scene luminance. */
  exposureEV?: number;
  resolutionScale?: number;
  maxPixels?: number;
  shadows?: boolean;
  /** Request multisampling for the HDR path. Direct rendering uses canvas MSAA. */
  samples?: 0 | 2 | 4;
  /** Highlight scattering fraction. Zero disables glare. */
  glare?: number;
}

const presets = {
  low:    { dpr: 1,   pixels: 1280 * 720,  shadows: false, samples: 0, glare: 0 },
  medium: { dpr: 1.5, pixels: 1920 * 1080, shadows: true,  samples: 0, glare: 0 },
  high:   { dpr: 2,   pixels: 2560 * 1440, shadows: true,  samples: 4, glare: .045 },
} as const;

function bounded(value: number | undefined, fallback: number, min: number, max: number) {
  return value !== undefined && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export function settings(options: RenderOptions) {
  const tier = options.tier ?? 'medium';
  const defaults = presets[tier];
  return {
    tier, maxDpr: defaults.dpr,
    maxPixels: Math.floor(bounded(options.maxPixels, defaults.pixels, 1, 3840 * 2160)),
    scale: bounded(options.resolutionScale, 1, .25, 1),
    exposure: 2 ** bounded(options.exposureEV, 0, -6, 6),
    shadows: options.shadows ?? defaults.shadows,
    samples: options.samples ?? defaults.samples,
    glare: bounded(options.glare, defaults.glare, 0, .25),
  };
}

export function viewport(width: number, height: number, dpr: number, limit: number, profile: ReturnType<typeof settings>) {
  const w = bounded(width, 1, 1, 1e6);
  const h = bounded(height, 1, 1, 1e6);
  const ratio = Math.min(
    bounded(dpr, 1, .25, profile.maxDpr),
    Math.sqrt(profile.maxPixels / (w * h)),
    limit / Math.max(w, h),
  ) * profile.scale;
  return {
    width: w, height: h, aspect: w / h, ratio,
    bufferWidth: Math.max(1, Math.floor(w * ratio)),
    bufferHeight: Math.max(1, Math.floor(h * ratio)),
  };
}
