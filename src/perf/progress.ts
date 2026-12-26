import { HZ } from '../contracts';

/**
 * Compare observed tick progression with the display timeline. Both observations
 * must be from the same visible, unpaused session and rAF phase. Absolute
 * microsecond rounding mirrors the host. Fractional carry-in is unknown.
 */
export function tickProgress(firstMs: number, firstTick: number, lastMs: number, lastTick: number) {
  if (!Number.isFinite(firstMs) || !Number.isFinite(lastMs) ||
      !Number.isSafeInteger(firstTick) || !Number.isSafeInteger(lastTick) ||
      firstTick < 0 || lastTick < firstTick) return null;
  const us = Math.round(lastMs * 1000) - Math.round(firstMs * 1000);
  if (!Number.isSafeInteger(us) || us <= 0) return null;
  const elapsedTicks = us * HZ / 1e6;
  const observed = lastTick - firstTick;
  // Extra ticks imply a resync or a sample from the wrong phase. Do not invent a deficit.
  if (observed > Math.ceil(elapsedTicks)) return null;
  return {
    wallMs: us / 1000,
    simulatedMs: observed * 1000 / HZ,
    observed,
    minMissing: Math.max(0, Math.floor(elapsedTicks) - observed),
    maxMissing: Math.max(0, Math.ceil(elapsedTicks) - observed),
  };
}
