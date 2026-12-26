import { node, button } from './elements'
import type { Career } from './progression'
import { rankingPoints } from './progression'
import { rankingForecast } from './planner'

export function rankPreview(state: Career) {
  const host = node('div', '', 'rank-preview')
  const rows = rankingForecast(state)
  const expiring = rows[0]!.expiring
  const toggle = button('Rank forecast', () => {
    preview.hidden = !preview.hidden
    toggle.setAttribute('aria-expanded', String(!preview.hidden))
  })
  toggle.setAttribute('aria-expanded', 'false')
  const preview = node('div')
  preview.hidden = true
  const table = node('table')
  table.setAttribute('aria-label', 'Projected standings by event finish')
  const heading = table.createTHead().insertRow()
  for (const text of ['Finish', 'Award', 'Total', 'Rank']) {
    const th = node('th', text)
    th.scope = 'col'
    heading.append(th)
  }
  const body = table.createTBody()
  for (const f of rows) {
    const tr = body.insertRow()
    const title = node('th', f.finish)
    title.scope = 'row'
    tr.append(title, node('td', '+' + f.award), node('td', String(f.total)), node('td', String(f.rank)))
  }
  const detail = expiring
    ? expiring + ' points from last season expire after this event.'
    : 'Your eight latest events count toward your rank.'
  preview.append(node('p', rankingPoints(state) + ' points now. ' + detail, 'hint'), table)
  host.append(toggle, preview)
  return host
}
