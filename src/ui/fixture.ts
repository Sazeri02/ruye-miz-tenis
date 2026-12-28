import { element } from './board'
import type { Circuit } from './circuit'

type View = ReturnType<NonNullable<Circuit>['read']>

export function fixturePreview(view: View) {
  const content = element('div', 'tt-guide')
  if (view.issue) {
    content.setAttribute('role', 'alert')
    content.append(element('p', '', view.issue))
    if (view.retry) content.append(element('p', '', 'Keep this tab open. Retry before leaving to protect your progress.'))
    return { content }
  }

  if (view.step.kind === 'play') {
    const { match, opponent } = view.step.appearance
    const card = element('div', 'tt-fixture')
    card.append(element('strong', '', match.round + ' · Table ' + match.table))
    for (const player of [view.player, opponent]) {
      const line = element('div')
      line.append(element('bdi', '', player.name), element('span', '', 'Seed ' + player.seed))
      card.append(line)
    }
    content.append(card, element('p', '', view.fresh
      ? 'Best of five. Starting replaces this match. Completed fixtures save on this device.'
      : 'Resume from the first serve of this fixture. The current match will be replaced.'))
    return { content, label: view.fresh ? 'Start circuit' : 'Resume circuit' }
  }

  if (view.last) {
    const { names, games, scores } = view.last
    const card = element('div', 'tt-fixture')
    const won = view.last.winner === view.player.id
    const round = view.report?.resultRound ?? 'Last result'
    card.append(element('strong', '', round + (won ? ' · Win' : ' · Loss') + ' · Games'))
    for (const [i, player] of names.entries()) {
      const line = element('div', i === (won ? 0 : 1) ? 'tt-result-won' : 'tt-result-lost')
      line.append(element('bdi', '', player), element('b', '', String(games[i])))
      card.append(line)
    }
    const sets = element('section', 'tt-sets')
    sets.setAttribute('aria-label', 'Game scores, ' + names[0] + ' first')
    for (const [index, [near, far]] of scores.entries()) {
      const score = element('span', '', near + '–' + far)
      score.title = 'Game ' + (index + 1) + ' · ' + names[near > far ? 0 : 1]
      sets.append(score)
    }
    card.append(sets)
    content.append(card)
  }

  if (view.step.kind === 'otherTables') {
    const eliminated = view.last && view.last.winner !== view.player.id
    const status = eliminated ? 'Your event is over. Finish the other tables to see the champion.'
      : 'Finish the other tables and play your next fixture.'
    content.append(element('p', '', view.results + ' of ' + (view.size - 1) + ' complete. ' + status))
    return { content, label: 'Continue draw' }
  }

  const champion = element('strong', '', 'Event winner · ')
  champion.append(element('bdi', '', view.step.champion.name))
  const next = element('p')
  if (view.complete) next.append('Circuit leader · ', element('bdi', '', view.leader.name))
  else if (view.report?.nextEvent) next.append('Next · ', element('bdi', '', view.report.nextEvent))
  else next.textContent = 'Play the opening match of your next event.'
  content.append(champion, next)
  return { content, label: view.complete ? undefined : 'Next event' }
}
