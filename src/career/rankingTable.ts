import { button, node } from './elements'
import { rankingHistory } from './history'
import { type Career, rankingPoints } from './progression'

/** The same event order and rank movement as the post-match summary. */
export function rankingTable(state: Career) {
  const container = node('div', '', 'rank-preview history')
  const rows = rankingHistory(state)
  if (!rows.length) return container
  const content = node('div')
  content.hidden = true
  const toggle = button('Rank history · ' + rankingPoints(state) + ' pts', () => {
    content.hidden = !content.hidden
    toggle.setAttribute('aria-expanded', String(!content.hidden))
  })
  toggle.setAttribute('aria-expanded', 'false')
  const table = node('table')
  table.setAttribute('aria-label', 'Events counting toward your rank')
  const headings = table.createTHead().insertRow()
  for (const label of ['Event', 'Points', 'Rank', 'Move']) {
    const th = node('th', label)
    th.scope = 'col'
    headings.append(th)
  }
  const body = table.createTBody()
  for (const entry of rows) {
    const row = body.insertRow()
    const event = node('th', entry.event.name)
    event.scope = 'row'
    event.append(node('small', 'S' + entry.result.season + ' · ' + entry.finish))
    if (entry.expiring) event.append(node('small', 'Expires next', 'expires'))
    const move = Math.abs(entry.movement)
    const change = node('td', move ? (entry.movement > 0 ? '↑ ' : '↓ ') + move : '—',
      entry.movement < 0 ? 'drop' : move ? '' : 'steady')
    change.setAttribute('aria-label', move ? (entry.movement > 0 ? 'Up ' : 'Down ') + move : 'Unchanged')
    row.append(event, node('td', String(entry.result.points)), node('td', String(entry.rank)), change)
  }
  content.append(node('p', 'Your latest results count. Rank and movement are shown at the end of each event.', 'hint'), table)
  container.append(toggle, content)
  return container
}
