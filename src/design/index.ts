import type { Phase, Side, Snapshot, StudioContext, StudioEvent, StudioModule } from '../contracts'
import { opponentTuning, resolveSettings } from './balance'
import { createMatchReview } from './match'
import { createProgression } from './progression'
import { createPractice, drills, type Drill, type Target } from './practice'

export * from './balance'
export * from './practice'
export * from './reception'

export interface CoachingPrompt {
  kind: 'review' | 'instruction'
  text: string
  target: Target | null
  progress?: string
  tactic?: string
}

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
  let activeDrill: Drill | undefined
  let milestoneGoal: number | null = null
  let lastTick = -1
  let phase: Phase = 'ready'
  let server: Side | undefined

  function restart(newSeries = false) {
    lastTick = -1
    phase = 'ready'
    server = undefined
    match = createMatchReview(newSeries ? [] : match.forRematch(settings.difficulty))
    startBlock()
  }

  function startBlock() {
    review = null
    milestoneGoal = activeDrill ? progression.milestoneGoal(settings.difficulty, activeDrill) : null
    practice = activeDrill && createPractice(
      activeDrill, settings.handedness, progression.challenge(settings.difficulty, activeDrill),
    )
  }

  const canServe = () => phase === 'ready' && server === 0 && !review

  type Block = ReturnType<ReturnType<typeof createPractice>['read']>
  function milestone(block: Block) {
    if (milestoneGoal === null) return null
    const redirectDue = block.corners?.redirected === 0
    const reached = block.hits >= milestoneGoal && !redirectDue
    const reachable = reached || (!block.complete && block.hits + block.remaining >= milestoneGoal)
    return { goal: milestoneGoal, redirectDue, reached, reachable }
  }
  function progressLine(block: Block) {
    const step = milestone(block)
    if (!step || phase === 'rally' || block.passed) return {}
    if (!block.complete && !step.reachable) {
      const left = block.remaining === 1 ? '1 attempt left' : block.remaining + ' attempts left'
      return { progress: left + ' · Focus on the next return.' }
    }
    const score = block.complete ? block.hits + '/' + block.blockSize : block.hits + (block.hits === 1 ? ' hit' : ' hits')
    const goal = step.reached ? 'Milestone reached' : 'Milestone ' + step.goal
    const redirect = step.redirectDue ? ' Redirect one feed.' : ''
    if (!block.complete && !block.canPass) return { progress: goal + ' · ' + score + '.' + redirect }
    const requirement = block.corners ? ' · Full goal ' : ' · Pass at '
    return { progress: goal + ' · ' + score + requirement + block.goal + '.' + redirect }
  }

  const api = {
    exportProgress: progression.serialize,
    restoreProgress(text: string) {
      if (!progression.restore(text)) return false
      activeDrill = undefined
      restart(true)
      return true
    },
    configure(raw: unknown, drill?: Drill) {
      if (drill !== undefined && !drills.includes(drill)) throw new RangeError('Unknown practice drill')
      settings = resolveSettings(raw, drill !== undefined)
      activeDrill = drill
      restart(true)
    },
    /** Repeat the drill or choose another one without resetting the engine. */
    continuePractice(drill = activeDrill) {
      if (!review || !drill || !drills.includes(drill) || phase === 'rally' || phase === 'match') return false
      activeDrill = drill
      startBlock()
      return true
    },
    frame(state: Snapshot) {
      // A menu restart renders the reset frame before any new serve is emitted.
      if (state.tick < lastTick) restart()
      lastTick = state.tick
      phase = state.phase
      server = state.server
    },
    event(event: StudioEvent, state?: Snapshot) {
      if (event.tick < lastTick || (event.kind === 'serve' && match.finished())) restart()
      lastTick = event.tick
      if (state) {
        phase = state.phase
        server = state.server
      } else if (event.kind === 'point' || event.kind === 'game' || event.kind === 'match') {
        phase = event.kind
      } else if (event.kind === 'serve' || event.kind === 'paddle') phase = 'rally'
      if (!practice) return match.observe(event)
      if (!practice.observe(event, state)) return
      const block = practice.read()
      if (block.complete) review = progression.record(settings.difficulty, block)
    },
    /** Consumer-facing cue. The raw read() view is for menus and telemetry. */
    coaching(): CoachingPrompt | null {
      if (!practice || settings.guidance === 'off') return null
      if (phase === 'rally' && (review || settings.guidance !== 'practice')) return null
      const block = practice.read()
      if (review) return { kind: 'review', text: review.cue, target: null, ...progressLine(block) }
      const issue = block.earlyCue ?? block.feedCue
      if (issue && phase === 'point') return { kind: 'instruction', text: issue, target: null }
      const setup = canServe() && settings.guidance === 'practice'
      return {
        kind: 'instruction', ...progressLine(block),
        ...(phase === 'point' && block.tacticCue ? { tactic: block.tacticCue } : {}),
        text: setup && block.openingCue ? block.openingCue : block.cue,
        target: settings.guidance === 'practice' ? block.target : null,
      }
    },
    read() {
      const block = practice?.read()
      return {
        settings: { ...settings }, opponent: opponentTuning(settings.difficulty),
        match: !practice && settings.guidance !== 'off' ? match.read(settings.difficulty) : null,
        practice: block ? { ...block, milestone: milestone(block), canServe: canServe() } : null,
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
