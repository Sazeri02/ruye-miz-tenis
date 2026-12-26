import type { InputCommand } from '../../src/contracts'

// Same input train as the QA low-return scout. This is a command replay,
// never a hand-authored paddle position or an instruction to create a hit.
export function lowReplay(step: number): InputCommand {
  return {
    moveX: 0, moveZ: 0, aimX: -0.55, aimZ: -0.5, power: 0.85, spin: 0.1,
    serve: step === 1, swing: (step - 1) % 80 === 6,
  }
}
