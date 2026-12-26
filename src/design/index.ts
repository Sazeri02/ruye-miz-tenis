import type { StudioContext, StudioEvent, StudioModule } from '../contracts'
import { opponentTuning, resolveSettings } from './balance'
import { createPractice, drills, type Drill } from './practice'

export * from './balance'
export * from './practice'

/** One session per arena. UI can access the same session by its root element. */
const sessions = new WeakMap<HTMLElement, DesignModule>()
export function designFor(root: HTMLElement) {
  return sessions.get(root)
}

export function createModule(ctx: StudioContext) {
  let settings = resolveSettings()
  let practice: ReturnType<typeof createPractice> | undefined
  const api = {
    configure(raw: unknown, drill?: Drill) {
      if (drill !== undefined && !drills.includes(drill)) throw new RangeError('Unknown practice drill')
      settings = resolveSettings(raw, drill !== undefined)
      practice = drill ? createPractice(drill, settings.handedness) : undefined
    },
    event(event: StudioEvent) {
      practice?.observe(event)
    },
    read() {
      return {
        settings: { ...settings }, opponent: opponentTuning(settings.difficulty),
        practice: practice?.read() ?? null,
      }
    },
    dispose() {
      practice = undefined
      if (sessions.get(ctx.root) === api) sessions.delete(ctx.root)
    },
  } satisfies StudioModule & Record<string, unknown>
  sessions.set(ctx.root, api)
  return api
}
export type DesignModule = ReturnType<typeof createModule>
