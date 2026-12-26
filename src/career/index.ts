import type { StudioContext, StudioModule } from '../contracts'
import { nextMatch } from './progression'
import type { Career, Player, Practice } from './progression'
import { advance, loadCareer, saveCareer, startCareer } from './save'
import type { CareerSave, LoadResult, SaveStorage } from './save'

export * from './progression'
export * from './save'

export type Fixture = NonNullable<ReturnType<typeof nextMatch>>
export type StorageStatus = LoadResult['status'] | ReturnType<typeof saveCareer>
export interface CareerModule extends StudioModule {
  readonly state: Career | null
  readonly active: Fixture | null
  readonly status: StorageStatus
  start(player: Player): void
  train(practice: Practice): void
  beginMatch(): Fixture
  leaveMatch(): void
}

function browserStorage(ctx: StudioContext) {
  try { return ctx.root.ownerDocument.defaultView?.localStorage } catch { return undefined }
}

/** Opt in via beginMatch immediately before resetting the near-side player's match. */
export function createModule(ctx: StudioContext, storage = browserStorage(ctx) as SaveStorage | undefined): CareerModule {
  const loaded = storage ? loadCareer(storage) : null
  let save = loaded?.save ?? null
  let status: StorageStatus = loaded?.status ?? 'unavailable'
  let active: Fixture | null = null
  function update(next: CareerSave) {
    save = next
    status = storage ? saveCareer(storage, next) : 'unavailable'
  }
  return {
    get state() { return save?.state ?? null },
    get active() { return active },
    get status() { return status },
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
      active = fixture
      return active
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
      if (!active || !save || event.kind !== 'match' || snapshot.phase !== 'match') return
      const games = snapshot.games
      if (games[event.side] !== (active.bestOf + 1) / 2 || games[1 - event.side] >= games[event.side]) return
      const next = advance(save, { id: active.id, games })
      active = null
      update(next)
    },
    dispose() { active = null }
  }
}
