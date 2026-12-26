import { createCareer, prepare, recordResult } from './progression'
import type { Career, MatchResult, Player, Practice } from './progression'

export interface CareerSave {
  readonly state: Career
  readonly actions: readonly (Practice | MatchResult)[]
  readonly draw?: string
}
export function startCareer(player: Player): CareerSave {
  return { state: createCareer(player), actions: [] }
}
export function advance(save: CareerSave, input: Practice | MatchResult): CareerSave {
  if (typeof input === 'string') {
    return { state: prepare(save.state, input), actions: [...save.actions, input] }
  }
  const state = recordResult(save.state, input)
  const { id, games, rival, card } = state.results[state.results.length - 1]!
  return { state, actions: [...save.actions, { id, games, ...(rival !== undefined && { rival }), ...(card && { card }) }] }
}

// Accidental corruption detection only. Local career data is never authoritative online.
function checksum(data: string): string {
  let value = 0x811c9dc5
  for (let i = 0; i < data.length; i++) value = Math.imul(value ^ data.charCodeAt(i), 0x01000193)
  return (value >>> 0).toString(16)
}

function payload(save: CareerSave) {
  return JSON.stringify({ player: save.state.player, actions: save.actions, draw: save.draw })
}

export function exportCareer(save: CareerSave): string {
  const data = payload(save)
  return JSON.stringify({ version: 1, data, checksum: checksum(data) })
}

export function importCareer(encoded: string): CareerSave {
  if (typeof encoded !== 'string') throw new Error('Invalid backup')
  // Editors may add a BOM, change outer whitespace or append a newline.
  // The embedded history is checksummed exactly, regardless of envelope layout.
  const envelope = JSON.parse(encoded.trim())
  if (envelope?.version !== 1 || Object.keys(envelope).length !== 3 || typeof envelope.data !== 'string' || checksum(envelope.data) !== envelope.checksum) {
    throw new Error('Damaged or unsupported career')
  }
  const { player, actions, draw } = JSON.parse(envelope.data)
  if (!Array.isArray(actions)) throw new Error('Invalid career history')
  let state = createCareer(player)
  for (const action of actions) {
    if (typeof action === 'string') {
      state = prepare(state, action as Practice)
    } else {
      if (!action || Object.keys(action).some(k => !['id', 'games', 'rival', 'card'].includes(k))) {
        throw new Error('Invalid match record')
      }
      state = recordResult(state, action)
    }
  }
  if (draw !== undefined && (!state.round || typeof draw !== 'string' || !draw)) {
    throw new Error('Invalid bracket checkpoint')
  }
  const save = { state, actions, ...(draw && { draw }) }
  if (payload(save) !== envelope.data) throw new Error('Unexpected career data')
  return save
}

export interface SaveStorage {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
}
export type LoadResult =
  | { status: 'loaded' | 'recovered', save: CareerSave }
  | { status: 'empty' | 'corrupt' | 'unavailable', save: null }

const key = 'ruye-miz-tenis.career.v1'
const slots = [key + '.a', key + '.b'] as const
function readSlots(storage: SaveStorage) {
  return slots.map(slot => {
    const raw = storage.getItem(slot)
    let save: CareerSave | null = null
    if (raw !== null) {
      try { save = importCareer(raw) } catch { /* Keep the other slot intact. */ }
    }
    return { slot, raw, save }
  }).sort((a, b) => (b.save?.actions.length ?? -1) - (a.save?.actions.length ?? -1))
}

function describe(entries: ReturnType<typeof readSlots>): LoadResult {
  const save = entries[0]!.save
  const damaged = entries.some(e => e.raw !== null && !e.save)
  if (save) return { status: damaged ? 'recovered' : 'loaded', save }
  return { status: damaged ? 'corrupt' : 'empty', save: null }
}

export function loadCareer(storage: SaveStorage): LoadResult {
  try {
    return describe(readSlots(storage))
  } catch {
    return { status: 'unavailable', save: null }
  }
}

/** Replace only the older slot. Refuse stale tabs, divergent histories or two damaged saves. */
export function saveCareer(storage: SaveStorage, save: CareerSave): 'saved' | 'conflict' | 'unavailable' {
  const encoded = exportCareer(save)
  const verified = importCareer(encoded)
  try {
    const entries = readSlots(storage)
    const current = entries[0]!
    if (!current.save && entries.some(e => e.raw !== null)) return 'conflict'
    if (current.save) {
      const canonical = exportCareer(current.save)
      if (canonical === encoded) return 'saved'
      const prefix = verified.actions.slice(0, current.save.actions.length)
      if (verified.actions.length <= current.save.actions.length ||
          canonical !== exportCareer({ state: verified.state, actions: prefix, draw: current.save.draw })) return 'conflict'
    }
    const target = entries[1]!.slot
    storage.setItem(target, encoded)
    return storage.getItem(target) === encoded ? 'saved' : 'unavailable'
  } catch {
    return 'unavailable'
  }
}

/** Internal writer for actions accepted by the live reducer. Verify both slots on
 * open, then compare their exact contents before each write instead of replaying
 * the career in the render loop. External imports still go through importCareer. */
export function openJournal(storage?: SaveStorage) {
  if (!storage) return null
  try {
    const entries = readSlots(storage)
    const loaded = describe(entries)
    let locked = loaded.status === 'corrupt'
    return {
      loaded,
      checkpoint(save: CareerSave, repair = false): ReturnType<typeof saveCareer> {
        if (locked && !repair) return 'conflict'
        try {
          if (entries.some(e => storage.getItem(e.slot) !== e.raw)) return 'conflict'
          const encoded = exportCareer(save)
          const target = entries[1]!
          storage.setItem(target.slot, encoded)
          if (storage.getItem(target.slot) !== encoded) return 'unavailable'
          target.raw = encoded
          target.save = save
          entries.reverse()
          locked = false
          return 'saved'
        } catch {
          return 'unavailable'
        }
      }
    }
  } catch {
    return null
  }
}
