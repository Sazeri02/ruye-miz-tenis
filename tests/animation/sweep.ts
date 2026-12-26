import type { InputCommand } from '../../src/contracts'

/** Same command in the interactive pose inspector and release regression. */
export function attempt(seed: number, tick: number, travel = false): InputCommand {
  return {
    moveX: travel && tick > 111 ? 0.83 * Math.sin((tick - 1 + seed * 17) / 63) : 0,
    moveZ: travel && tick > 111 ? 0.52 * Math.cos((tick - 1 + seed * 21) / 55) : 0,
    serve: tick === 1,
    swing: (tick - 1) % 80 === 66 + (seed % 13),
    aimX: ((seed % 5) - 2) * 0.42,
    aimZ: (((seed * 37) % 11) - 5) * 0.2,
    power: 0.15 + (seed % 7) * 0.14,
    spin: (((seed * 17) % 9) - 4) * 0.25,
  }
}
