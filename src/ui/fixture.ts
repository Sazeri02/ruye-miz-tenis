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

  if (view.step.kind === 'otherTables') {
    content.append(element('p', '', view.results + ' of ' + (view.size - 1) +
      ' matches complete. Resolve other tables and play your next fixture if you advance.'))
    return { content, label: 'Continue draw' }
  }

  content.append(element('strong', '', view.step.champion.name + ' wins the event'),
    element('p', '', view.complete ? 'Circuit complete.' : 'Play the opening match of your next event.'))
  return { content, label: view.complete ? undefined : 'Next event' }
}
