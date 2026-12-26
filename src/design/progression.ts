import type { TimingComparison } from './timing'
import { receiveCue, type ReceiveSplit } from './reception'
import type { Placement } from './placement'
import { difficulties, type Difficulty } from './balance'
import { blockSize, drills, practiceGoal, type Challenge, type Drill, type Result } from './practice'

interface RecordCard {
  blocks: number
  best: number
  consecutivePasses: number
  mastered: boolean
}

function freshCard(): RecordCard {
  return { blocks: 0, best: 0, consecutivePasses: 0, mastered: false }
}

const tips: Record<Exclude<Result, 'target'>, string> = {
  miss: 'Start your recovery earlier and meet the bounce in front.',
  fault: 'Shorten the swing and clear the net before adding pace.',
  outside: 'Aim through the centre of the marked area.',
}

interface CompletedBlock {
  drill: Drill
  hits: number
  passed: boolean
  needsSwitch: boolean
  needsRedirect: boolean
  corners: { redirected: number } | null
  placement: Placement | null
  timing: TimingComparison | null
  receiveSplits: ReceiveSplit[] | null
  goal: number
  results: readonly Result[]
}

/** Compare like with like. An elite block cannot promote or erase a club record. */
export function createProgression() {
  const cards = new Map<string, RecordCard>()
  // Recent form is local to this arena. Never erase a saved personal record.
  const recent = new Map<string, number[]>()
  function card(level: Difficulty, drill: Drill) {
    return cards.get(level + '/' + drill) ?? freshCard()
  }
  function challenge(level: Difficulty, drill: Drill): Challenge {
    const current = card(level, drill)
    return current.mastered || current.consecutivePasses > 0 ? 'confirm' : 'build'
  }
  function milestoneGoal(level: Difficulty, drill: Drill) {
    if (challenge(level, drill) === 'confirm') return null
    const start = { depth: 3, touch: 2, switch: 1 }
    const scores = recent.get(level + '/' + drill) ?? []
    const typical = scores.length === 3 ? scores.slice().sort((a, b) => a - b)[1]
      : Math.max(0, ...scores)
    const goal = Math.max(start[drill], typical + 1)
    return goal < practiceGoal(drill) ? goal : null
  }
  function record(level: Difficulty, block: CompletedBlock) {
    const { drill, hits, passed, results } = block
    const previous = card(level, drill)
    const key = level + '/' + drill
    if (challenge(level, drill) === 'build') {
      // Repeating a straight block cannot raise a redirection goal.
      const demonstrated = block.corners?.redirected === 0 ? 0 : hits
      recent.set(key, [...(recent.get(key) ?? []).slice(-2), demonstrated])
    }
    const consecutivePasses = passed ? previous.consecutivePasses + 1 : 0
    const mastered = previous.mastered || consecutivePasses >= 2
    cards.set(level + '/' + drill, {
      blocks: previous.blocks + 1, best: Math.max(previous.best, hits),
      consecutivePasses, mastered,
    })
    const errors = { miss: 0, fault: 0, outside: 0 }
    for (const result of results) if (result !== 'target') errors[result]++
    const mainError = (['miss', 'fault', 'outside'] as const)
      .reduce((a, b) => errors[a] >= errors[b] ? a : b)
    const next = drills.find(item => !card(level, item).mastered)
    const recommendation = !passed || !mastered ? drill : next ?? null
    const cue = block.needsRedirect && hits >= block.goal
      ? 'Redirect a middle or opposite-side feed into the requested corner.'
      : block.needsSwitch && hits >= block.goal
      ? 'Hit each corner twice and link two consecutive targets.'
      : !passed && mainError === 'outside' && block.placement ? block.placement.cue
      : !passed && mainError === 'fault' && block.timing ? block.timing.cue
      : !passed && mainError === 'fault' ? receiveCue(block.receiveSplits, errors.fault) ?? tips.fault
      : !passed ? tips[mainError]
      : !mastered && drill === 'touch' ? 'Now shorten the landing zone to 48 cm from the net.'
      : !mastered ? 'Repeat the block to confirm consistency.'
      : next ? 'Take the same control into the next drill.'
      : 'Try a match to test all three placements under pressure.'
    return { recommendation, cue, placement: block.placement, masteredNow: mastered && !previous.mastered, errors }
  }
  function read(level: Difficulty) {
    return drills.map(drill => ({ drill, ...card(level, drill) }))
  }
  function serialize() {
    const entries = difficulties.flatMap(difficulty => read(difficulty)
      .filter(entry => entry.blocks > 0)
      .map(entry => ({ difficulty, ...entry })))
    return JSON.stringify({ version: 1, entries })
  }

  function restore(text: string): boolean {
    if (typeof text !== 'string' || text.length > 8192) return false
    let data
    try { data = JSON.parse(text) } catch { return false }
    if (data?.version !== 1 || !Array.isArray(data.entries) ||
        data.entries.length > difficulties.length * drills.length) return false

    const restored = new Map<string, RecordCard>()
    for (const entry of data.entries) {
      if (!entry || !difficulties.includes(entry.difficulty) || !drills.includes(entry.drill)) return false
      const { difficulty, drill, blocks, best, consecutivePasses, mastered } = entry
      const key = difficulty + '/' + drill
      if (restored.has(key) || !Number.isSafeInteger(blocks) || blocks < 1 ||
          !Number.isInteger(best) || best < 0 || best > blockSize ||
          !Number.isSafeInteger(consecutivePasses) || consecutivePasses < 0 ||
          consecutivePasses > blocks || typeof mastered !== 'boolean') return false
      if ((mastered || consecutivePasses > 0) && best < practiceGoal(drill)) return false
      if (!mastered && consecutivePasses >= 2) return false
      // A broken mastery streak needs at least pass, pass, fail, then any new streak.
      if (mastered && consecutivePasses < 2 && blocks < 3 + consecutivePasses) return false
      // A perfect switch hit count can still miss the redirection criterion.
      if (drill !== 'switch' && blocks === 1 && best >= practiceGoal(drill) && consecutivePasses === 0) return false
      restored.set(key, { blocks, best, consecutivePasses, mastered })
    }
    recent.clear()
    cards.clear()
    for (const [key, entry] of restored) cards.set(key, entry)
    return true
  }
  return { read, record, challenge, milestoneGoal, serialize, restore }
}
