import { button, node } from './elements'
import { calendar, seasonReport, type Career } from './progression'

export function seasonPanel(state: Career) {
  const container = node('div', '', 'season-panel')
  const panel = node('div')
  const toggle = button('Season records', () => {
    panel.hidden = !panel.hidden
    toggle.setAttribute('aria-expanded', String(!panel.hidden))
  }, 'season-toggle')
  panel.hidden = true
  toggle.setAttribute('aria-expanded', 'false')
  const paging = node('div', '', 'step')
  const heading = node('strong')
  let season = state.season
  const previous = button('‹', () => show(season - 1))
  const next = button('›', () => show(season + 1))
  previous.setAttribute('aria-label', 'Previous season')
  next.setAttribute('aria-label', 'Next season')
  paging.append(previous, heading, next)
  const content = node('div', '', 'season-content')
  content.setAttribute('aria-live', 'polite')
  panel.append(paging, content)
  container.append(toggle, panel)

  function show(number: number) {
    const report = seasonReport(state, number)
    season = number
    heading.textContent = 'Season ' + season
    const focused = document.activeElement
    previous.disabled = season === 1
    next.disabled = season === state.season
    paging.hidden = state.season === 1
    const title = node('p', (paging.hidden ? 'Season ' + season + ' · ' : '') +
      (report.complete ? 'Complete' : 'In progress'), 'caption')
    const status = node('div', '', 'meta')
    status.append(node('span', report.points + ' season points'),
      node('span', 'Rank ' + report.openingRank + ' → ' + report.rank))
    const totals = node('div', '', 'skills')
    for (const [kind, value] of [
      ['Matches', report.wins + '–' + report.losses],
      ['Games', report.gamesWon + '–' + report.gamesLost],
      ['Titles', String(report.titles)]
    ] as const) {
      const stat = node('span', kind)
      stat.append(node('strong', value))
      totals.append(stat)
    }
    const results = node('ol', '', 'stops')
    let active: HTMLButtonElement | undefined
    const details = node('div', '', 'event-record')
    for (const result of report.finishes) {
      const event = calendar[result.week - 1]!
      const label = node('span', event.name)
      label.append(node('small', (result.won ? 'Champion' : result.round) + ' · ' + result.opponent))
      const row = node('li')
      const select = button('', () => {
        const closing = select === active
        active?.setAttribute('aria-expanded', 'false')
        details.remove()
        active = undefined
        if (closing) return
        const prior = state.seasons[season - 2]?.finishes[result.week - 1]
        active = select
        select.setAttribute('aria-expanded', 'true')
        const score = (result.won ? 'Won ' : 'Lost ') + result.games.join('–')
        details.replaceChildren(node('strong', result.round + ' · ' + score))
        if (result.card) details.append(node('p', result.card.map(pair => pair.join('–')).join('  ·  ')))
        if (prior) {
          const difference = result.points - prior.points
          const change = difference === 0 ? 'No change' : (difference > 0 ? '+' : '−') + Math.abs(difference) + ' pts'
          details.append(node('p', 'Last season · ' + (prior.won ? 'Champion' : prior.round) + ' · ' + prior.points + ' pts'),
            node('p', change, difference < 0 ? 'warning' : ''))
        }
        row.append(details)
        details.scrollIntoView({ block: 'nearest' })
      }, 'season-stop')
      select.setAttribute('aria-expanded', 'false')
      select.append(node('small', String(result.week).padStart(2, '0')), label, node('small', '+' + result.points))
      row.append(select)
      results.append(row)
    }
    const empty = node('p', 'No completed events this season.', 'hint')
    content.replaceChildren(title, status, totals, results.childElementCount ? results : empty)
    if (previous.disabled && focused === previous) next.focus()
    if (next.disabled && focused === next) previous.focus()
  }
  show(season)
  return container
}
