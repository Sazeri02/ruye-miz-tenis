import type { Appearance } from './circuit'

interface Fixture {
  id: string
  player: { name: string }
  event: { name: string }
  round: string
  opponent: string
  bestOf: number
}

interface Career {
  careerFor(root: HTMLElement): { active: Fixture | null } | undefined
}

/** Observe department 21's mounted career. It owns selection, results and persistence. */
export function careerFeed(root: HTMLElement, apply: (fixture: Appearance) => void) {
  const api = import.meta.glob<Career>('../career/index.ts', { eager: true })['../career/index.ts']
  const career = api?.careerFor?.(root)
  if (!career) return
  let id: string | undefined
  function update() {
    const fixture = career?.active
    if (!fixture || fixture.id === id) return
    id = fixture.id
    apply({
      names: [fixture.player.name, fixture.opponent],
      eventTitle: fixture.event.name + ' · ' + fixture.round,
      round: fixture.round,
      bestOf: fixture.bestOf,
    })
  }
  root.addEventListener('careerchange', update)
  update()
  return { dispose() { root.removeEventListener('careerchange', update) } }
}
