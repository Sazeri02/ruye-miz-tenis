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
  let open: { button: HTMLButtonElement, row: HTMLTableRowElement } | undefined
  for (const entry of rows) {
    const row = body.insertRow()
    const event = node('th')
    event.scope = 'row'
    const reveal = button('', () => {
      const wasOpen = open?.button === reveal
      open?.row.remove()
      open?.button.setAttribute('aria-expanded', 'false')
      open = undefined
      if (wasOpen) return
      const expanded = node('tr', '', 'breakdown')
      const cell = expanded.insertCell()
      cell.colSpan = 4
      cell.append(detail(entry))
      row.after(expanded)
      reveal.setAttribute('aria-expanded', 'true')
      open = { button: reveal, row: expanded }
      expanded.scrollIntoView({ block: 'nearest' })
    }, 'event-toggle')
    reveal.setAttribute('aria-expanded', 'false')
    const name = node('span', entry.event.name)
    name.append(node('small', 'S' + entry.result.season + ' · ' + entry.finish))
    if (entry.expiring) name.append(node('small', 'Expires next', 'expires'))
    reveal.append(name)
    event.append(reveal)
    const move = Math.abs(entry.movement)
    const change = node('td', move ? (entry.movement > 0 ? '↑ ' : '↓ ') + move : '—',
      entry.movement < 0 ? 'drop' : move ? '' : 'steady')
    change.setAttribute('aria-label', move ? (entry.movement > 0 ? 'Up ' : 'Down ') + move : 'Unchanged')
    row.append(event, node('td', String(entry.result.points)), node('td', String(entry.rank)), change)
  }
  content.append(node('p', 'Select an event to see how your points changed. Rank shows where you stood after each event.', 'hint'), table)
  container.append(toggle, content)
  return container
}
// Additional interaction for browsing event results with controller focus.
function detail(row: ReturnType<typeof rankingHistory>[number]) {
  const total = row.total - row.net
  const result = node('div', '', 'ranking-detail')
  result.append(node('strong', (row.result.won ? 'Won ' : 'Lost ') + row.result.games.join('–') + '  ·  ' + row.result.opponent))
  const calculation = [total + ' pts']
  if (row.expired) calculation.push('− ' + row.expired + ' expired')
  calculation.push('+ ' + row.result.points + ' earned', '= ' + row.total + ' pts')
  result.append(node('p', calculation.join('  ')))
  if (row.result.card) {
    result.append(node('p', row.result.card.map(score => score.join('–')).join('   ·   ')))
  }
  return result
}
