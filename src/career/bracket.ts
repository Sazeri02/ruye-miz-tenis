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

  function show(index: number) {
    const selected = preview.stages[index]!
    stages.forEach((tab, i) => tab.setAttribute('aria-pressed', String(index === i)))
    list.replaceChildren()
    for (const game of selected.matches) {
      const group = node('div', '', 'bracket-match')
      const left = game.current ? 'Your match' : game.onPath ? 'Your route' : game.label
      const info = node('div', '', 'meta')
      info.append(node('span', left), node('span', game.completed ? 'Complete' : game.table ? 'Table ' + game.table : ''))
      if (game.current || game.onPath) group.classList.add('route')
      group.append(info)
      for (const entry of game.entrants) {
        const row = node('div', '', 'entrant')
        if (entry.mine) row.classList.add('mine')
        if (entry.won) row.classList.add('winner')
        if (!entry.known) row.classList.add('pending')
        row.append(node('small', entry.seed ? '#' + entry.seed : ''), node('bdi', entry.name),
          node('span', entry.games === null ? '' : String(entry.games)))
        group.append(row)
      }
      list.append(group)
    }
  }
  show(preview.stages.findIndex(stage => stage.current))
  const exit = button('Back to match', back, 'back')
  panel.append(exit, toolbar, list)
  return panel
}
