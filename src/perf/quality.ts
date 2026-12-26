/** Optional settings for the renderer/arena owners. Gameplay objects keep full fidelity. */
export const qualityTiers = {
  economy: { maxPixels: 960 * 540, maxDpr: 1, shadowMap: 512, crowdFraction: 0.25 },
  balanced: { maxPixels: 1600 * 900, maxDpr: 1.5, shadowMap: 1024, crowdFraction: 0.6 },
  high: { maxPixels: 2560 * 1440, maxDpr: 2, shadowMap: 2048, crowdFraction: 1 },
} as const;
export type QualityTier = keyof typeof qualityTiers;

/** Three floors drawing-buffer dimensions. CSS layout and pointer coordinates stay intact. */
export function pixelRatioFor(tier: QualityTier, width: number, height: number, dpr: number) {
  if (![width, height, dpr].every(v => v > 0 && Number.isFinite(v))) return 1;
  const { maxDpr, maxPixels } = qualityTiers[tier];
  return Math.min(dpr, maxDpr, Math.sqrt(maxPixels / (width * height)));
}

/** Use projected pixel diameter for optional scenery only. Hysteresis prevents LOD flicker. */
export function useDetailedMesh(projectedPx: number, wasDetailed: boolean, cutoffPx = 40) {
  return projectedPx >= cutoffPx * (wasDetailed ? 0.85 : 1.15);
}

const levels = ['economy', 'balanced', 'high'] as const;

/**
 * Fixed-memory, time-based controller. Consecutive bad seconds trigger a downgrade.
 * A clean eight seconds is needed to restore detail. Time spent hidden must be excluded.
 */
export class QualityController {
  private level: number;
  private readonly period: number;
  private elapsed = 0;
  private count = 0;
  private slow = 0;
  private bad = 0;
  private good = 0;
  private severe = 0;
  private contactOnly = false;

  constructor(initial: QualityTier, fps: number) {
    if (!Number.isFinite(fps) || fps <= 0) throw new RangeError('Invalid display target');
    this.level = levels.indexOf(initial);
    this.period = 1000 / fps;
  }

  get preferContacts() { return this.contactOnly; }
  get tier() { return levels[this.level]!; }

  interrupt() {
    this.elapsed = this.count = this.slow = this.bad = this.good = this.severe = 0;
  }

  /** Returns a tier only when the recommendation changes. */
  observe(intervalMs: number): QualityTier | undefined {
    if (!Number.isFinite(intervalMs) || intervalMs <= 0) return;
    // At full resolution a software renderer can take seconds to present
    // a handful of frames. Do not wait forty such frames for the pixel cap.
    this.severe = intervalMs > this.period * 3 ? Math.min(this.severe + 1, 8) : 0;
    if (this.level > 0 && this.severe === 8) {
      this.level = 0;
      this.interrupt();
      return this.tier;
    }
    // Only reduce the depth pass if a second run of severe misses persists
    // after the economy pixel ceiling has already been applied.
    if (this.level === 0 && this.severe === 8) this.contactOnly = true;
    // Limit the weight of isolated GC or navigation stalls in the decision.
    this.elapsed += Math.min(intervalMs, 100);
    this.count++;
    if (intervalMs > this.period * 1.1) this.slow++;
    if (this.elapsed < 1000 - 1e-6) return;
    const fraction = this.slow / this.count;
    this.bad = fraction > 0.15 ? this.bad + 1 : 0;
    this.good = fraction <= 0.02 ? this.good + 1 : 0;
    this.elapsed = this.count = this.slow = 0;
    const direction = this.bad >= 2 ? -1 : this.good >= 8 ? 1 : 0;
    if (!direction || !levels[this.level + direction]) return;
    this.level += direction;
    this.contactOnly = false;
    this.interrupt();
    return this.tier;
  }
}

/** Structural subset of RenderModule.configure. The presenter retains buffer ownership. */
export interface PresentationPort {
  configure(options: { maxPixels: number; resolutionScale: number }): void;
}

/**
 * Scale only pixel load. Preserve the presenter's calibrated lighting, AA and
 * postprocessing. A policy change is applied once, never on every frame.
 */
export function presentationAdapter(port: PresentationPort, ceiling: QualityTier = 'high') {
  let applied: QualityTier | undefined;
  return (recommended: QualityTier) => {
    const tier = levels.indexOf(recommended) > levels.indexOf(ceiling) ? ceiling : recommended;
    if (applied === tier) return;
    port.configure({
      maxPixels: qualityTiers[tier].maxPixels,
      resolutionScale: tier === 'economy' ? 0.8 : 1,
    });
    applied = tier;
  };
}
