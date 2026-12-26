import { HZ, type StudioModule, type InputCommand, type Snapshot, type StudioEvent } from '../contracts'

interface Engine {
  reset(seed: number): Snapshot
  step(command: InputCommand): { state: Snapshot; events: StudioEvent[] }
}

export function createLoop(engine: Engine, modules: StudioModule[], seed: number) {
  let state = engine.reset(seed)
  let fraction = 0
  let last: number | undefined
  let paused = false
  let restartSeed: number | undefined
  return {
    pause() { last = undefined },
    setPaused(value: boolean) {
      paused = value
      last = undefined
    },
    // UI may request a rematch while iterating frame hooks. Reset only
    // between frames, so every module observes the same match boundary.
    restart(nextSeed = seed) {
      // Do not let WebAssembly's i32 conversion silently alias another fixture.
      if (!Number.isInteger(nextSeed) || nextSeed < 0 || nextSeed > 0xffffffff) {
        throw new RangeError('Expected an unsigned 32-bit match seed')
      }
      restartSeed = nextSeed
    },
    advance(ms: number, idle?: readonly StudioModule[]) {
      // Even a paused restart requires a complete scene update.
      const frames = paused && restartSeed === undefined && idle ? idle : modules
      if (restartSeed !== undefined) {
        state = engine.reset(restartSeed)
        last = undefined
        fraction = 0
        restartSeed = undefined
      }
      // Work in absolute microseconds to avoid rounding each frame separately.
      const now = Math.round(ms * 1000)
      const elapsed = paused ? 0 : Math.max(0, now - (last ?? now))
      last = paused ? undefined : now
      fraction += elapsed * HZ
      const due = Math.floor(fraction / 1e6)
      fraction %= 1e6
      const steps = Math.min(due, 16)
      for (let j = 0; j < steps; j++) {
        const c: InputCommand = {
          moveX: 0, moveZ: 0, aimX: 0, aimZ: 0, power: 0, spin: 0, swing: false, serve: false
        }
        for (const m of modules) m.input?.(c, state)
        const next = engine.step(c)
        if (next.state.tick !== state.tick + 1) throw Error('Non-consecutive simulation tick')
        state = next.state
        for (const e of next.events) for (const m of modules) m.event?.(e, state)
      }
      for (const m of frames) m.frame?.(state, Math.min(elapsed / 1e6, 16 / HZ), fraction / 1e6)
      return { tick: state.tick, dropped: due - steps }
    }
  }
}
