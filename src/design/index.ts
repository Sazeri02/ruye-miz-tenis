import type { StudioContext, StudioEvent, StudioModule } from '../contracts'
import { opponentTuning, resolveSettings } from './balance'
import { createProgression } from './progression'
import { createPractice, drills, type Drill } from './practice'

export * from './balance'
export * from './practice'

/** One session per arena. UI can access the same session by its root element. */
const sessions = new WeakMap<HTMLElement, DesignModule>()
export function designFor(root: HTMLElement) {
  return sessions.get(root)
}

export function createModule(ctx: StudioContext) {
  const progression = createProgression()
  let review: ReturnType<typeof progression.record> | null = null
  let settings = resolveSettings()
  let practice: ReturnType<typeof createPractice> | undefined
  const api = {
    configure(raw: unknown, drill?: Drill) {
      if (drill !== undefined && !drills.includes(drill)) throw new RangeError('Unknown practice drill')
      review = null
      settings = resolveSettings(raw, drill !== undefined)
      practice = drill ? createPractice(drill, settings.handedness) : undefined
    },
    event(event: StudioEvent) {
      if (!practice?.observe(event)) return
      const block = practice.read()
      if (block.complete) review = progression.record(settings.difficulty, block)
    },
    read() {
      return {
        settings: { ...settings }, opponent: opponentTuning(settings.difficulty),
        practice: practice?.read() ?? null,
        progress: progression.read(settings.difficulty),
        review: review && settings.guidance !== 'off'
          ? { ...review, errors: { ...review.errors } } : null,
      }
    },
    dispose() {
      review = null
      practice = undefined
      if (sessions.get(ctx.root) === api) sessions.delete(ctx.root)
    },
  } satisfies StudioModule & Record<string, unknown>
  sessions.set(ctx.root, api)
  return api
}
export type DesignModule = ReturnType<typeof createModule>
