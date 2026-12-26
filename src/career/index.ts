import type { StudioContext, StudioModule } from '../contracts'
import { drawFixture, drawResult } from './draw'
import type { CareerDraw } from './draw'
import { captureScorecard } from './scorecard'
import { nextMatch } from './progression'
import type { Career, Player, Practice } from './progression'
import { advance, exportCareer, importCareer, openJournal, startCareer } from './save'
import type { CareerSave, LoadResult, SaveStorage, saveCareer } from './save'

export * from './progression'
export { advance, exportCareer, importCareer, loadCareer, saveCareer, startCareer } from './save'
export type { CareerSave, LoadResult, SaveStorage } from './save'
export * from './draw'
export * from './planner'

export type Fixture = NonNullable<ReturnType<typeof nextMatch>>
export type StorageStatus = LoadResult['status'] | ReturnType<typeof saveCareer>
export interface CareerModule extends StudioModule {
  readonly state: Career | null
  readonly active: Fixture | null
  readonly status: StorageStatus
  readonly scoringError: string | null
  backup(): string
  recover(encoded: string): void
  start(player: Player): void
  train(practice: Practice): void
  beginMatch(): Fixture
  beginDrawMatch(draw: CareerDraw): NonNullable<ReturnType<typeof drawFixture>> & { onRecorded(): void }
  leaveMatch(): void
}

function browserStorage(ctx: StudioContext) {
  try { return ctx.root.ownerDocument.defaultView?.localStorage } catch { return undefined }
}

/** Opt in via beginMatch immediately before resetting the near-side player's match. */
export function createModule(ctx: StudioContext, storage: SaveStorage | undefined = browserStorage(ctx)): CareerModule {
  const journal = openJournal(storage)
  const loaded = journal?.loaded
  let save = loaded?.save ?? null
  let status: StorageStatus = loaded?.status ?? 'unavailable'
  let active: Fixture | null = null
  let drawBound = false
  let scoringError: string | null = null
  let capture = captureScorecard()
  function update(next: CareerSave) {
    save = next
    status = journal?.checkpoint(next) ?? 'unavailable'
  }
  return {
    get state() { return save?.state ?? null },
    get active() { return active },
    get status() { return status },
    get scoringError() { return scoringError },
    backup() {
      if (!save) throw new Error('No career to export')
      return exportCareer(save)
    },
    recover(encoded) {
      if (save) throw new Error('Career slot occupied')
      const restored = importCareer(encoded)
      status = journal?.checkpoint(restored, true) ?? 'unavailable'
      if (status === 'conflict') throw new Error('Career changed in another tab')
      save = restored
    },
    start(player) {
      if (save || status === 'corrupt') throw new Error('Career slot occupied')
      update(startCareer(player))
    },
    train(practice) {
      if (!save) throw new Error('Create a player first')
      update(advance(save, practice))
    },
    beginMatch() {
      const fixture = save && nextMatch(save.state)
      if (!fixture || active) throw new Error('Fixture unavailable')
      scoringError = null
      capture = captureScorecard()
      drawBound = false
      active = fixture
      return active
    },
    beginDrawMatch(draw) {
      if (active || !save) throw new Error('Fixture unavailable')
      const binding = drawFixture(save.state, draw)
      if (!binding) throw new Error('Waiting for the bracket')
      scoringError = null
      drawBound = true
      active = binding.fixture
      return {
        ...binding,
        onRecorded() {
          if (!save || active !== binding.fixture) return
          const next = advance(save, drawResult(draw, binding))
          active = null
          update(next)
        }
      }
    },
    leaveMatch() { active = null },
    input(command) {
      if (!active) return
      // Only constrain the player's command. Physics and contact remain native.
      const { power, spin, footwork, precision } = active.attributes
      command.power *= 0.7 + 0.3 * power / 99
      command.spin *= 0.7 + 0.3 * spin / 99
      command.moveX *= 0.8 + 0.2 * footwork / 99
      command.moveZ *= 0.8 + 0.2 * footwork / 99
      command.aimX *= 0.85 + 0.15 * precision / 99
      command.aimZ *= 0.85 + 0.15 * precision / 99
    },
    event(event, snapshot) {
      if (drawBound || !active || !save) return
      let outcome
      try { outcome = capture(event, snapshot) } catch (error) {
        scoringError = error instanceof Error ? error.message : 'Invalid scoring stream'
        // A broken stream must not affect the render loop or advance the bracket.
        active = null
        return
      }
      if (!outcome) return
      const next = advance(save, { id: active.id, ...outcome })
      active = null
      update(next)
    },
    dispose() { active = null }
  }
}
