import type { Snapshot, StudioContext, StudioEvent, StudioModule } from '../contracts'
import { opponentTuning, resolveSettings } from './balance'
import { createMatchReview } from './match'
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
  let match = createMatchReview()
  const progression = createProgression()
  let review: ReturnType<typeof progression.record> | null = null
  let settings = resolveSettings()
  let practice: ReturnType<typeof createPractice> | undefined
  const api = {
    configure(raw: unknown, drill?: Drill) {
      if (drill !== undefined && !drills.includes(drill)) throw new RangeError('Unknown practice drill')
      review = null
      match = createMatchReview()
      settings = resolveSettings(raw, drill !== undefined)
      practice = drill ? createPractice(drill, settings.handedness, progression.challenge(settings.difficulty, drill)) : undefined
    },
    event(event: StudioEvent, _state?: Snapshot) {
      if (!practice) return match.observe(event)
      if (!practice.observe(event)) return
      const block = practice.read()
      if (block.complete) review = progression.record(settings.difficulty, block)
    },
    read() {
      return {
        settings: { ...settings }, opponent: opponentTuning(settings.difficulty),
        match: !practice && settings.guidance !== 'off' ? match.read(settings.difficulty) : null,
        practice: practice?.read() ?? null,
        progress: progression.read(settings.difficulty),
        review: review && settings.guidance !== 'off'
          ? { ...review, placement: review.placement && { ...review.placement }, errors: { ...review.errors } } : null,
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
