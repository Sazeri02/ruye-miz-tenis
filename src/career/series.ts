import { button, node } from './elements'
import { calendar } from './progression'
import type { RivalRecord } from './rival'

export function series(record: RivalRecord) {
  const section = node('div', '', 'series')
  const details = node('div', '', 'series-details')
  details.hidden = true
  const trigger = button('Head to head · ' + record.wins + '–' + record.losses, () => {
    details.hidden = !details.hidden
    trigger.setAttribute('aria-expanded', String(!details.hidden))
    if (!details.hidden) section.scrollIntoView({ block: 'nearest' })
  }, 'season-toggle')
  trigger.setAttribute('aria-expanded', 'false')
  details.append(node('p', 'Your record against ' + record.opponent),
    node('small', record.gamesWon + ' games won · ' + record.gamesLost + ' lost'))
  for (const match of record.recent) {
    const row = node('div', '', 'series-row')
    const result = (match.won ? 'W ' : 'L ') + match.games.join('–')
    row.append(node('span', 'S' + match.season + ' · ' + calendar[match.week - 1]!.name),
      node('b', result))
    details.append(row, node('small', match.round))
    if (match.card) {
      const scores = node('small', '', 'series-scores')
      for (const pair of match.card) scores.append(node('span', pair.join('–')))
      details.append(scores)
    }
  }
  section.append(trigger, details)
  return section
}
