import type { PreparedAppearance } from './appearance'
import { drawPreview } from './drawPreview'
import { button, node } from './elements'

export function bracket(appearance: PreparedAppearance, back: () => void) {
  const preview = drawPreview(appearance)
  const panel = node('div', '', 'bracket')
  const toolbar = node('div', '', 'bracket-tabs')
  const list = node('div', '', 'bracket-list')
  list.setAttribute('aria-live', 'polite')
  const stages = preview.stages.map((stage, index) => {
    const tab = button(stage.name, () => show(index))
    toolbar.append(tab)
    return tab
  })

  function show(index: number, highlight?: string) {
    const selected = preview.stages[index]!
    stages.forEach((tab, i) => tab.setAttribute('aria-pressed', String(index === i)))
    list.replaceChildren()
    for (const game of selected.matches) {
      const next = preview.stages[index + 1]?.matches.find(match => match.id === game.next)
      const group = next
        ? button('', () => show(index + 1, next.id), 'bracket-match')
        : node('div', '', 'bracket-match')
      const left = game.label + (game.current ? ' · Your match' : game.onPath ? ' · Your route' : '')
      const info = node('span', '', 'meta')
      info.append(node('span', left), node('span', game.completed ? 'Complete' : game.table ? 'Table ' + game.table : ''))
      if (game.current || game.onPath) group.classList.add('route')
      group.append(info)
      for (const entry of game.entrants) {
        const row = node('span', '', 'entrant')
        if (entry.mine) row.classList.add('mine')
        if (entry.won) row.classList.add('winner')
        if (!entry.known) row.classList.add('pending')
        row.append(node('small', entry.seed ? '#' + entry.seed : ''), node('bdi', entry.name),
          node('span', entry.games === null ? '' : String(entry.games)))
        group.append(row)
      }
      if (next) group.append(node('span', 'Winner to ' + next.label + ' ›', 'successor'))
      else group.tabIndex = 0
      list.append(group)
      if (game.id === highlight) group.focus()
    }
  }
  show(preview.stages.findIndex(stage => stage.current))
  const exit = button('Back to match', back, 'back')
  panel.append(exit, toolbar, list)
  return panel
}
