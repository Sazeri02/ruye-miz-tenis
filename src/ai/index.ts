import type { InputCommand, Phase, Side, Snapshot, StudioContext, StudioModule } from '../contracts'

export type Skill = 'club' | 'advanced' | 'elite'
export interface OpponentWasm {
  _tt_ai_reset(seed: number, skill: number, side: Side): void
  _tt_ai_change_ends(): void
  _tt_ai_step(tick: number, phase: number, server: Side, a: number, b: number,
    bx: number, by: number, bz: number, x0: number, z0: number, x1: number, z1: number): number
  _tt_ai_axis(axis: number): number
}

const phaseId: Record<Phase, number> = { ready: 0, rally: 1, point: 2, game: 3, match: 4 }
const skillId: Record<Skill, number> = { club: 0, advanced: 1, elite: 2 }

export interface OpponentModule extends StudioModule {
  bind(wasm: OpponentWasm, seed: number, skill?: Skill, side?: Side): void
  changeEnds(): void
  command(state: Snapshot): InputCommand
}

// The shared input hook belongs to the human. A dispatcher with separate input
// channels may call command() instead of stepping an engine-owned opponent.
export function createModule(_ctx: StudioContext): OpponentModule {
  let api: OpponentWasm | undefined
  return {
    bind(wasm, seed, skill = 'advanced', side = 1) {
      wasm._tt_ai_reset(seed, skillId[skill], side)
      api = wasm
    },
    changeEnds() {
      if (!api) throw new Error('Bind the studio WASM instance before changing ends')
      api._tt_ai_change_ends()
    },
    command(state) {
      if (!api) throw new Error('Bind the studio WASM instance before requesting opponent input')
      const ball = state.ball.position
      const a = state.players[0].position
      const b = state.players[1].position
      const flags = api._tt_ai_step(state.tick, phaseId[state.phase], state.server,
        state.score[0], state.score[1], ball.x, ball.y, ball.z, a.x, a.z, b.x, b.z)
      return {
        moveX: api._tt_ai_axis(0), moveZ: api._tt_ai_axis(1),
        aimX: api._tt_ai_axis(2), aimZ: api._tt_ai_axis(3),
        power: api._tt_ai_axis(4), spin: api._tt_ai_axis(5),
        swing: Boolean(flags & 1), serve: Boolean(flags & 2)
      }
    },
    dispose() { api = undefined }
  }
}
