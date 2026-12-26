import type { InputCommand } from '../../src/contracts'

/** Same command in the interactive pose inspector and release regression. */
export function attempt(seed: number, tick: number): InputCommand {
  return {
    moveX: 0,
    moveZ: 0,
    serve: tick === 1,
    swing: (tick - 1) % 80 === 66 + (seed % 13),
    aimX: ((seed % 5) - 2) * 0.42,
    aimZ: (((seed * 37) % 11) - 5) * 0.2,
    power: 0.15 + (seed % 7) * 0.14,
    spin: (((seed * 17) % 9) - 4) * 0.25,
  }
}
