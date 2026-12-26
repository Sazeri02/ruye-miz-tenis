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

// Space at 120 ms, then S and D through the diagonal retreat at a 20 ms cadence.
// The command for step n acts on packet n - 1.
export function retreat(tick: number): InputCommand {
  const diagonal = tick > 201 && tick <= 302
  return {
    moveX: diagonal ? Math.SQRT1_2 : 0,
    moveZ: diagonal ? Math.SQRT1_2 : tick > 148 && tick <= 364 ? 1 : 0,
    aimX: 0,
    aimZ: 0,
    spin: 0,
    power: tick === 29 ? 0.2128 : 0,
    serve: tick === 29,
    swing: false,
  }
}
