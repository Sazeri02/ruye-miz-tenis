import { HZ, type Side, type Snapshot, type StudioEvent } from '../contracts'
import { element, label } from './board'
import type { Pair } from './score'
import type { RallySummary } from './statistics'

// A short exit within the engine's one-second point or two-second game break.
const fadeTicks = Math.round(.18 * HZ)

function shotLine({ contacts, peak }: RallySummary) {
  const speed = Math.round(peak * 3.6)
  return contacts + (contacts === 1 ? ' shot' : ' shots') + (speed ? ' · Peak ' + speed + ' km/h' : '')
}

/** Keep a single, measurable title for the broadcast camera. */
export function createAnnouncement(names: Pair<string>) {
  const node = element('div', 'tt-flash')
  node.setAttribute('role', 'status')
  node.setAttribute('aria-atomic', 'true')
  node.hidden = true
  const call = element('div', 'tt-call')
  const shots = element('div', 'tt-shots')
  node.append(call, shots)
  let cutoff = 0
  let remaining = Infinity
  let shownWinner: Side | undefined
  let deciding: { tick: number; summary: RallySummary } | undefined

  function show(side: Side | undefined, before: string, after = '', summary?: RallySummary) {
    if (side === undefined) label(call, before)
    else call.replaceChildren(before, element('bdi', '', names[side]), after)
    label(shots, summary ? shotLine(summary) : '')
    node.classList.toggle('tt-near', side === 0)
    node.classList.toggle('tt-far', side === 1)
    node.style.removeProperty('--tt-fade')
    remaining = Infinity
    node.hidden = false
  }

  function announce({ kind, side, tick }: StudioEvent, phase: Snapshot['phase'], summary?: RallySummary) {
    if (kind !== 'point' && kind !== 'let' && kind !== 'game') return
    // The match engine emits point, game and potentially match on the same
    // tick. Publish just the highest award to the live region.
    if (phase === 'match') return
    if (kind === 'point' && phase === 'game') {
      deciding = summary && { tick, summary }
      return
    }
    if (kind === 'game' && deciding && deciding.tick === tick) summary = deciding.summary
    deciding = undefined
    node.classList.toggle('tt-point', kind === 'point')
    cutoff = tick + (kind === 'game' ? 2 : 1) * HZ
    if (kind === 'let') show(undefined, 'Let · Serve again')
    else show(side, kind === 'point' ? 'Point · ' : 'Game · ', '', summary)
  }

  function update({ phase, tick }: Snapshot, winner: Side | undefined, dt: number, reset: boolean) {
    if (reset) deciding = undefined
    if (winner !== undefined) {
      if (shownWinner !== winner) {
        shownWinner = winner
        node.classList.remove('tt-point')
        show(winner, '', ' wins')
      }
      return
    }
    shownWinner = undefined
    if (node.hidden) return
    // Count from the event tick even if it landed partway through a batch.
    // A replay can advance presentation time with the live tick held. A pause
    // advances neither clock. Never extend a title or restart a fading one.
    const next = Math.min(cutoff - tick, remaining - dt * HZ)
    if (reset || phase === 'ready' || phase === 'rally' || next <= 0) node.hidden = true
    else if (next < fadeTicks && next !== remaining) {
      node.style.setProperty('--tt-fade', String(next / fadeTicks))
    }
    remaining = next
  }
  return { node, announce, update }
}
