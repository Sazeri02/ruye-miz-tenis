export type RenderTier = 'low' | 'medium' | 'high';

export interface RenderOptions {
  tier?: RenderTier;
  /** Stops relative to the arena's reference exposure. +1 doubles scene luminance. */
  exposureEV?: number;
  resolutionScale?: number;
  maxPixels?: number;
  maxDpr?: number;
  /** Optional supersampling floor. All quality, hardware and memory caps take priority. */
  minDpr?: number;
  /** Budget for module-owned offscreen attachments. Excludes canvas and scene. */
  targetMiB?: number;
  shadows?: boolean;
  /** Request multisampling for the HDR path. Direct rendering uses canvas MSAA. */
  samples?: 0 | 2 | 4;
  /** Highlight scattering fraction. Zero disables glare. */
  glare?: number;
  /** Screen-space ambient occlusion strength. Available on high only. */
  occlusion?: number;
  /** Apply the broadcast rig's focus and shutter on high-quality matches. */
  broadcastLens?: boolean;
  /** Optional live HDR subpixel smoothing strength. No temporal feedback. */
  smoothing?: number;
  /** Reserve memory for multi-frame AA. Only active when present receives a still ID. */
  temporal?: boolean;
  /** Converge on paused matches only when spare attachment space is available. */
  pausedAA?: boolean;
}

const presets = {
  low:    { dpr: 1.25, pixels: 1280 * 720,  shadows: false, samples: 0, glare: 0 },
  medium: { dpr: 1.5, pixels: 1920 * 1080, shadows: true,  samples: 0, glare: 0 },
  high:   { dpr: 2,   pixels: 2560 * 1440, shadows: true,  samples: 4, glare: .045 },
} as const;

function bounded(value: number | undefined, fallback: number, min: number, max: number) {
  return value !== undefined && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

export function requestedTier(search: string): RenderTier | undefined {
  const tier = new URLSearchParams(search).get('render');
  return tier === 'high' || tier === 'medium' || tier === 'low' ? tier : undefined;
}

export function requestedMinDpr(search: string) {
  const value = Number(new URLSearchParams(search).get('renderDpr'));
  return Number.isFinite(value) && value >= 1 && value <= 2 ? value : undefined;
}

export function requestedEV(search: string) {
  const raw = new URLSearchParams(search).get('renderEV')?.trim();
  if (!raw) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && Math.abs(value) <= 2 ? value : undefined;
}

export function requestedOcclusion(search: string) {
  const raw = new URLSearchParams(search).get('renderAO')?.trim();
  if (!raw) return undefined;
  const value = Number(raw);
  return Number.isFinite(value) && value >= 0 && value <= 1 ? value : undefined;
}

export function settings(options: RenderOptions) {
  const tier = options.tier ?? 'medium';
  const defaults = presets[tier];
  return {
    tier, minDpr: bounded(options.minDpr, .25, .25, 2),
    maxDpr: bounded(options.maxDpr, defaults.dpr, .25, 2),
    maxPixels: Math.floor(bounded(options.maxPixels, defaults.pixels, 1, 3840 * 2160)),
    targetBytes: bounded(options.targetMiB, 128, 8, 512) * 1024 * 1024,
    scale: bounded(options.resolutionScale, 1, .25, 1),
    exposure: 2 ** bounded(options.exposureEV, 0, -6, 6),
    shadows: options.shadows ?? defaults.shadows,
    samples: options.samples ?? defaults.samples,
    temporal: options.temporal ?? false,
    pausedAA: options.pausedAA ?? tier === 'high',
    smoothing: bounded(options.smoothing, tier === 'high' ? .65 : 0, 0, 1),
    broadcastLens: tier === 'high' && (options.broadcastLens ?? true),
    occlusion: tier === 'high' ? bounded(options.occlusion, 0, 0, 1) : 0,
    glare: bounded(options.glare, defaults.glare, 0, .25),
  };
}

/** Intersect formats. A driver supporting 4x does not necessarily support 2x. */
export function commonSamples(requested: number, colors: ArrayLike<number>, depth: ArrayLike<number>) {
  const available = Array.from(depth);
  return Math.max(0, ...Array.from(colors).filter(n => n <= requested && available.includes(n)));
}

/** RGBA16F + depth24 (padded to 32), including resolve attachments.
 * Round quarter-resolution buffers up by budgeting one extra row/column per tile.
 */
export function targetBytes(width: number, height: number, samples: number, glare: boolean, temporal = false) {
  return width * height * (12 * (1 + samples) + (temporal ? 8 : 0)) +
    (glare ? Math.ceil(width / 4) * Math.ceil(height / 4) * 16 : 0);
}

export function viewport(width: number, height: number, dpr: number, limit: number, profile: ReturnType<typeof settings>, hdrSamples?: number) {
  const w = bounded(width, 1, 1, 1e6);
  const h = bounded(height, 1, 1, 1e6);
  let ratio = Math.min(
    Math.max(profile.minDpr, bounded(dpr, 1, .25, 2)), profile.maxDpr,
    Math.sqrt(profile.maxPixels / (w * h)),
    limit / Math.max(w, h),
  );
  if (hdrSamples !== undefined) {
    // Include partial tiles on either edge before estimating the isotropic scale.
    const slack = profile.glare > 0 ? 3 * (w + h) * ratio + 9 : 0;
    ratio = Math.min(ratio, Math.sqrt(Math.max(1, profile.targetBytes - slack) /
      (w * h * targetBytes(4, 4, hdrSamples, profile.glare > 0, profile.temporal) / 16)));
  }
  ratio *= profile.scale;
  return {
    width: w, height: h, aspect: w / h, ratio,
    bufferWidth: Math.max(1, Math.floor(w * ratio)),
    bufferHeight: Math.max(1, Math.floor(h * ratio)),
  };
}
