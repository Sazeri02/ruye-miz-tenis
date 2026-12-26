import { designFor } from '../design'
import { careerHost } from './host'
import { describeFixture } from './fixture'
import type { CareerMatch, MatchActions } from './fixture'
import type { PreparedAppearance } from './appearance'
import { mountCareerDesk } from './desk'
import type { StudioContext, StudioModule } from '../contracts'
import { drawFixture, drawResult } from './draw'
import type { CareerDraw } from './draw'
import { captureScorecard } from './scorecard'
import { nextMatch } from './progression'
import type { Career, Player, Practice } from './progression'
import { advance, exportCareer, importCareer, openJournal, saveCareer, startCareer } from './save'
import type { CareerSave, LoadResult, SaveStorage } from './save'

export * from './progression'
export { advance, exportCareer, importCareer, loadCareer, saveCareer, startCareer } from './save'
export type { CareerSave, LoadResult, SaveStorage } from './save'
export * from './draw'
export * from './drawPreview'
export * from './planner'
export * from './history'
export { headToHead, type RivalRecord } from './rival'

export * from './fixture'
export * from './host'
export * from './appearance'
export type StorageStatus = LoadResult['status'] | ReturnType<typeof saveCareer>
export interface CareerModule extends StudioModule {
  readonly state: Career | null
  readonly active: CareerMatch | null
  readonly status: StorageStatus
  readonly scoringError: string | null
  readonly hasDraw: boolean
  retryStorage(): StorageStatus
  backup(): string
  recover(encoded: string): void
  start(player: Player): void
  train(practice: Practice): void
  trainPlan(sessions: readonly Practice[]): void
  beginMatch(): CareerMatch
  restoreDraw<T extends CareerDraw>(load: (encoded: string) => T): T | null
  beginDrawMatch(draw: CareerDraw, onCancel?: () => void): NonNullable<ReturnType<typeof drawFixture>> & { onRecorded(): void }
  leaveMatch(): void
}

const instances = new WeakMap<HTMLElement, CareerModule>()

/** UI receives the same root as the host. Never instantiate a second career to reach it. */
export function careerFor(root: HTMLElement) {
  return instances.get(root)
}

// The design module owns tactical review. Preserve existing guidance, and
// never replace a separate training drill. A native CPU still needs its own
// tier on the engine reset for opponent behavior to change.
function configureReview(root: HTMLElement, match: CareerMatch) {
  const design = designFor(root)
  if (!design) return
  const { practice, settings } = design.read()
  if (!practice) design.configure({ ...settings, difficulty: match.skill, handedness: match.player.hand })
}

// Supply the registered tournament preview when playing a seeded appearance.
// Omit it for the independent schedule. Only the host owns the native reset.
export function launchCareerMatch(root: HTMLElement, actions: MatchActions, prepared?: PreparedAppearance): CareerMatch {
  const career = careerFor(root)
  if (!career || (prepared && prepared.career !== career)) throw new Error('Career module unavailable')
  if (prepared) prepared.begin()
  else career.beginMatch()
  const match = career.active
  if (!match) throw new Error('Career launch interrupted')
  try {
    const host = careerHost(root)
    // The host queues a reset between frames. Keep the original board if
    // it refuses the request, and never wake a replaced or cancelled host.
    const verify = () => {
      if (career.active !== match || careerHost(root) !== host) throw new Error('Career launch interrupted')
    }
    actions.restart(match.engineSeed, match.skill)
    verify()
    host?.present(match)
    verify()
    configureReview(root, match)
    actions.setPaused(false)
    return match
  } catch (error) {
    if (career.active === match) career.leaveMatch()
    throw error
  }
}

function browserStorage(ctx: StudioContext) {
  try { return ctx.root.ownerDocument.defaultView?.localStorage } catch { return undefined }
}

/** Opt in via beginMatch immediately before resetting the near-side player's match. */
export function createModule(ctx: StudioContext, storage: SaveStorage | undefined = browserStorage(ctx)): CareerModule {
  let journal = openJournal(storage)
  const loaded = journal?.loaded
  let save = loaded?.save ?? null
  let status: StorageStatus = loaded?.status ?? 'unavailable'
  let active: CareerMatch | null = null
  let desk: ReturnType<typeof mountCareerDesk> | undefined
  let disposed = false
  let drawBound = false
  let cancelDraw: (() => void) | undefined
  function detachDraw() {
    const cancel = cancelDraw
    cancelDraw = undefined
    cancel?.()
  }
  let lastInputTick = -1
  function ensureMounted() {
    if (disposed) throw new Error('Career module disposed')
  }
  function notify() {
    if (ctx.root?.dispatchEvent) ctx.root.dispatchEvent(new Event('careerchange'))
  }
  let scoringError: string | null = null
  let capture = captureScorecard()
  function retry(): StorageStatus {
    storage ??= browserStorage(ctx)
    if (!storage) return 'unavailable'
    if (!save) {
      journal = openJournal(storage)
      if (!journal) return 'unavailable'
      save = journal.loaded.save
      return journal.loaded.status
    }
    // Reconnecting to a store may expose a different player or a newer history.
    // Use full prefix verification before attaching the fast live writer.
    const result = saveCareer(storage, save)
    if (result !== 'saved') return result
    journal = openJournal(storage)
    if (!journal) return 'unavailable'
    if (!journal.loaded.save || exportCareer(journal.loaded.save) !== exportCareer(save)) {
      journal = null
      return 'conflict'
    }
    return 'saved'
  }
  function update(next: CareerSave) {
    save = next
    status = journal?.checkpoint(next) ?? retry()
    notify()
  }
  const module: CareerModule = {
    get state() { return save?.state ?? null },
    get active() { return active },
    get status() { return status },
    get hasDraw() { return !!save?.draw },
    get scoringError() { return scoringError },
    retryStorage() {
      ensureMounted()
      status = retry()
      notify()
      return status
    },
    backup() {
      if (!save) throw new Error('No career to export')
      return exportCareer(save)
    },
    recover(encoded) {
      ensureMounted()
      if (save) throw new Error('Career slot occupied')
      const restored = importCareer(encoded)
      status = journal?.checkpoint(restored, true) ?? 'unavailable'
      if (status === 'conflict') throw new Error('Career changed in another tab')
      save = restored
      notify()
    },
    start(player) {
      ensureMounted()
      if (save || status === 'corrupt') throw new Error('Career slot occupied')
      update(startCareer(player))
    },
    train(practice) {
      ensureMounted()
      if (!save) throw new Error('Create a player first')
      update(advance(save, practice))
    },
    trainPlan(sessions) {
      ensureMounted()
      if (!save || !save.state.sessions || !Array.isArray(sessions) ||
          sessions.length !== save.state.sessions) throw new Error('Select all remaining sessions')
      // Validate both sessions against the evolving state before any write.
      let next = save
      for (const practice of sessions as readonly Practice[]) {
        if (typeof practice !== 'string') throw new Error('Invalid practice')
        next = advance(next, practice)
      }
      update(next)
    },
    beginMatch() {
      ensureMounted()
      if (save?.draw) throw new Error('Resume your saved draw first')
      const fixture = save && nextMatch(save.state)
      if (!fixture || active) throw new Error('Fixture unavailable')
      scoringError = null
      capture = captureScorecard()
      drawBound = false
      active = describeFixture(fixture)
      lastInputTick = -1
      notify()
      return active
    },
    restoreDraw(load) {
      ensureMounted()
      if (!save?.draw) return null
      const draw = load(save.draw)
      drawFixture(save.state, draw)
      return draw
    },
    beginDrawMatch(draw, onCancel) {
      ensureMounted()
      if (active || !save) throw new Error('Fixture unavailable')
      const binding = drawFixture(save.state, draw)
      if (!binding) throw new Error('Waiting for the bracket')
      scoringError = null
      drawBound = true
      cancelDraw = onCancel
      const fixture = describeFixture(binding.fixture, binding.matchId)
      active = fixture
      notify()
      return {
        ...binding, fixture,
        onRecorded() {
          if (!save || active !== fixture) return
          const next = advance(save, drawResult(draw, binding))
          // A single journal write preserves both sides of a mid-event win.
          const bracket = next.state.round > 0 ? draw.save?.() : undefined
          active = null
          cancelDraw = undefined
          update(bracket ? { ...next, draw: bracket } : next)
        }
      }
    },
    leaveMatch() {
      if (!active) return
      active = null
      detachDraw()
      notify()
    },
    input(command, state) {
      if (!active) return
      // The host can restart between frames after an abandoned partial match.
      if (!drawBound && state.tick < lastInputTick) capture = captureScorecard()
      lastInputTick = state.tick
      // Only constrain the player's command. Physics and contact remain native.
      const { power, spin, footwork, precision } = active.attributes
      const drive = 0.7 + 0.3 * power / 99
      // Preserve control of a touch serve. Native stance and brush use
      // the requested service depth and a 0.40 power transition.
      // The exact release can follow a held preview in the same frame.
      // While receiving, keep normal stroke and movement ratings.
      const serving = command.serve || (state.phase === 'ready' && state.server === 0)
      if (serving) {
        if (command.power > .40) command.power = .40 + (command.power - .40) * drive
      } else command.power *= drive
      // Negative service trim first opens the blade before it produces
      // backspin. Keep that neutral region and scale the extra brush.
      const brush = 0.7 + 0.3 * spin / 99
      if (serving && command.spin < 0) {
        if (command.spin < -.80) command.spin = -.80 + (command.spin + .80) * brush
      } else command.spin *= brush
      // Service targets are absolute. Pulling wide serves towards the
      // server can move a cross-court ball back over the centre line.
      if (!serving) {
        // A server can set up unopposed. Footwork limits still apply
        // to receiving and closing the distance in a rally.
        const movement = 0.8 + 0.2 * footwork / 99
        command.moveX *= movement
        command.moveZ *= movement
        const placement = 0.85 + 0.15 * precision / 99
        command.aimX *= placement
        command.aimZ *= placement
      }
    },
    event(event, snapshot) {
      if (drawBound || !active || !save) return
      let outcome
      try { outcome = capture(event, snapshot) } catch (error) {
        scoringError = error instanceof Error ? error.message : 'Invalid scoring stream'
        // A broken stream must not affect the render loop or advance the bracket.
        active = null
        notify()
        return
      }
      if (!outcome) return
      const next = advance(save, { id: active.id, ...outcome })
      active = null
      update(next)
    },
    frame() { desk?.frame() },
    dispose() {
      active = null
      disposed = true
      detachDraw()
      desk?.dispose()
      if (ctx.root && instances.get(ctx.root) === module) instances.delete(ctx.root)
    }
  }
  if (ctx.root) {
    instances.get(ctx.root)?.dispose?.()
    instances.set(ctx.root, module)
    if (ctx.canvas && typeof location !== 'undefined' && new URLSearchParams(location.search).has('career')) {
      desk = mountCareerDesk(ctx.root, module, prepared => {
        const host = careerHost(ctx.root)
        if (host) return launchCareerMatch(ctx.root, host, prepared)
        if (prepared) prepared.begin()
        else module.beginMatch()
        if (!module.active) throw new Error('Fixture interrupted')
        configureReview(ctx.root, module.active)
        return module.active
      })
    }
  }
  return module
}
