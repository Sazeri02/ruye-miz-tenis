// All values here are design targets. Only the native engine decides contact and legality.
export const difficulties = ['foundation', 'club', 'league', 'tour'] as const
export type Difficulty = (typeof difficulties)[number]
export type Guidance = 'off' | 'between-points' | 'practice'
export interface DesignSettings {
  difficulty: Difficulty
  guidance: Guidance
  handedness: 'right' | 'left'
}

export interface OpponentTuning {
  /** Normalized opponent skill passed to adapters that accept a scalar. */
  skill: number
  /** Reaction delay, placement spread and attacking frequency for AI calibration. */
  reactionMs: number
  aimSpreadM: number
  attackShare: number
}

const opponents: Record<Difficulty, OpponentTuning> = {
  foundation: { skill: 0.18, reactionMs: 320, aimSpreadM: 0.24, attackShare: 0.18 },
  club:       { skill: 0.44, reactionMs: 255, aimSpreadM: 0.18, attackShare: 0.36 },
  league:     { skill: 0.69, reactionMs: 205, aimSpreadM: 0.13, attackShare: 0.54 },
  tour:       { skill: 0.92, reactionMs: 165, aimSpreadM: 0.09, attackShare: 0.72 },
}

/** Accept stale saves without letting arbitrary keys or NaNs override tuning. */
export function resolveSettings(raw: unknown = {}, practice = false): DesignSettings {
  const value = (raw && typeof raw === 'object' ? raw : {}) as Partial<DesignSettings>
  return {
    difficulty: difficulties.find(name => name === value.difficulty) ?? 'club',
    guidance: value.guidance === 'off' ? 'off'
      : practice && value.guidance === 'practice' ? 'practice' : 'between-points',
    handedness: value.handedness === 'left' ? 'left' : 'right',
  }
}

export function opponentTuning(difficulty: Difficulty): OpponentTuning {
  return { ...opponents[difficulty] }
}

/** A shot is a tactical choice, separate from the controller's stroke binding. */
export const tactics = ['contain', 'drive', 'finish'] as const
export type Tactic = (typeof tactics)[number]
export interface Opportunity {
  /** Ball centre above the net cord at contact. Negative means below net height. */
  heightM: number
  /** Time available for preparation after the previous recovery. */
  setupMs: number
  /** Intended bounce distance to nearest sideline, net or end line. */
  marginM: number
}
interface Tradeoff {
  setupMs: number
  heightM: number
  marginM: number
  pressure: number
  recoveryMs: number
}
const tradeoffs: Record<Tactic, Tradeoff> = {
  contain: { setupMs: 100, heightM: -0.12, marginM: 0.08, pressure: 0.32, recoveryMs: 130 },
  drive:   { setupMs: 210, heightM: -0.02, marginM: 0.14, pressure: 0.65, recoveryMs: 205 },
  finish:  { setupMs: 320, heightM:  0.12, marginM: 0.21, pressure: 1.00, recoveryMs: 320 },
}
const unit = (n: number) => Math.min(1, Math.max(0, n))

/** Post-point review only. Costs are relative, never probabilities or shot modifiers. */
export function reviewOpportunity(input: Opportunity) {
  const { heightM, setupMs, marginM } = input
  if (![heightM, setupMs, marginM].every(Number.isFinite) || setupMs < 0 || marginM < 0) {
    throw new RangeError('Expected finite contact height, non-negative setup and margin')
  }
  const choices = tactics.map(tactic => {
    const plan = tradeoffs[tactic]
    const costs = {
      rushed: unit((plan.setupMs - setupMs) / 160),
      low: unit((plan.heightM - heightM) / 0.18),
      narrow: unit((plan.marginM - marginM) / 0.16),
    }
    const risk = 1 - (1 - costs.rushed) * (1 - costs.low) * (1 - costs.narrow)
    const value = plan.pressure * (1 - risk) - risk * 0.55 - plan.recoveryMs / 1600
    return { tactic, pressure: plan.pressure, recoveryMs: plan.recoveryMs, costs, risk, value }
  })
  const best = choices.reduce((a, b) => b.value > a.value ? b : a)
  return { recommended: best.tactic, choices }
}
