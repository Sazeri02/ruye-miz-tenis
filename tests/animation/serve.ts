import type { InputCommand } from '../../src/contracts'

// Cartesian product of three powers, horizontal and depth targets and spins.
export function serveVariant(id: number, tick: number): InputCommand {
  return {
    moveX: 0,
    moveZ: 0,
    aimX: Math.floor(id / 9) % 3 - 1,
    aimZ: Math.floor(id / 3) % 3 - 1,
    spin: id % 3 - 1,
    power: [0.2128, 0.7, 1][Math.floor(id / 27) % 3],
    serve: tick === 30,
    swing: false,
  }
}
