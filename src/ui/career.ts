import type { MatchActions } from './menu'
import type { Appearance } from './circuit'

interface Fixture {
  id: string
  player: { name: string }
  event: { name: string }
  round: string
  opponent: string
  bestOf: number
}

interface RecordState {
  player: { name: string }
  rank: number
  season: number
  week: number
  results: readonly { id: string; points: number }[]
}

interface CareerSession {
  active: Fixture | null
  state: RecordState | null
  backup(): string
  retryStorage(): string
}

interface Career {
  careerFor(root: HTMLElement): CareerSession | undefined
}

/** Observe department 21's mounted career. It owns selection, results and persistence. */
export function careerFeed(
  root: HTMLElement, hud: HTMLElement, actions: MatchActions, apply: (fixture: Appearance) => void,
) {
  const api = import.meta.glob<Career>('../career/index.ts', { eager: true })['../career/index.ts']
  const career = api?.careerFor?.(root)
  if (!career) return
  const desk = root.querySelector<HTMLDialogElement>('dialog.tt-career')
  // The desk owns its controls. Suspend the exhibition until the actual fixture is chosen.
  let waiting = !!desk?.open
  if (waiting) {
    hud.hidden = true
    actions.setPaused?.(true)
  }
  let id: string | undefined
  let initialRank: number | undefined
  function update() {
    const fixture = career?.active
    if (!fixture || fixture.id === id) return
    id = fixture.id
    initialRank = career?.state?.rank
    apply({
      names: [fixture.player.name, fixture.opponent],
      eventTitle: fixture.event.name + ' · ' + fixture.round,
      round: fixture.round,
      bestOf: fixture.bestOf,
    })
    if (waiting) {
      waiting = false
      actions.restart?.()
      actions.setPaused?.(false)
      hud.hidden = false
    }
  }
  root.addEventListener('careerchange', update)
  update()
  return {
    get available() { return !desk && !id },
    get profile() {
      const state = career.state
      if (!state) return
      return { name: state.player.name, rank: state.rank, season: state.season, week: state.week }
    },
    openDesk() {
      const view = root.ownerDocument.defaultView
      if (!view || desk || id) return
      const url = new URL(view.location.href)
      url.searchParams.set('career', '1')
      view.location.assign(url.href)
    },
    resume() {
      const view = root.ownerDocument.defaultView
      if (!view || !desk || !id) return 'unavailable'
      try {
        const status = career.retryStorage()
        if (status !== 'saved') return status
        view.location.reload()
        return 'saved'
      } catch { return 'unavailable' }
    },
    download() {
      const doc = root.ownerDocument
      const view = doc.defaultView
      if (!view) return false
      try {
        const link = doc.createElement('a')
        const blob = new Blob([career.backup()], { type: 'application/json' })
        link.href = URL.createObjectURL(blob)
        link.download = 'ruye-miz-tenis-career.json'
        link.click()
        view.setTimeout(() => URL.revokeObjectURL(link.href), 1000)
        return true
      } catch { return false }
    },
    outcome() {
      const state = career.state
      const entry = state?.results.at(-1)
      if (!state || !entry || entry.id !== id) return
      const rank = initialRank && initialRank !== state.rank
        ? 'Rank ' + initialRank + ' → ' + state.rank : 'Rank ' + state.rank
      const award = entry.points ? entry.points + ' event points' : 'Next round'
      return { rank, award, season: state.season, week: state.week }
    },
    get active() { return !!id },
    dispose() {
      root.removeEventListener('careerchange', update)
      if (waiting) actions.setPaused?.(false)
    },
  }
}

export type CareerFeed = ReturnType<typeof careerFeed>
