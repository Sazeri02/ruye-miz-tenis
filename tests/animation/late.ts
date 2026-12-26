import type { InputCommand } from '../../src/contracts'

// Space and J taps from the integrated 20 ms presentation trace. Input is
// read before step(), so the step index is one beyond the command tick.
export function lateReturn(step: number, repeat = false): InputCommand {
  const serve = step === 29
  const chop = repeat && step === 430
  const swing = step === 413 || chop
  return {
    moveX: 0,
    moveZ: 0,
    aimX: 0,
    aimZ: 0,
    power: serve ? 0.76 * 0.28 : chop ? 0.52 * 0.28 : swing ? 0.85 * 0.28 : 0,
    spin: chop ? -0.72 : swing ? 0.26 : 0,
    serve,
    swing,
  }
}
