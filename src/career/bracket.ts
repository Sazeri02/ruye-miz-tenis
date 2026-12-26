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
      const left = (game.label === 'F' ? 'Final' : game.label) + (game.current ? ' · Your match' : game.onPath ? ' · Your route' : '')
      const info = node('span', '', 'meta')
      info.append(node('span', left), node('span', game.completed ? 'Complete' : game.table ? 'Table ' + game.table : ''))
      if (game.current || game.onPath) group.classList.add('route')
      group.append(info)
      for (const [side, entry] of game.entrants.entries()) {
        const row = node('span', '', 'entrant')
        if (entry.mine) row.classList.add('mine')
        if (entry.won) row.classList.add('winner')
        if (!entry.known) row.classList.add('pending')
        const name = node('span')
        name.append(node('bdi', entry.name))
        const total = node('span', entry.games === null ? '' : String(entry.games), 'game-total')
        if (entry.mine) name.append(' ', node('span', 'You', 'identity'))
        row.append(node('small', entry.seed ? '#' + entry.seed : ''), name, total)
        if (game.completed) {
          const scores = node('span', '', 'game-scores')
          game.card.forEach((pair, index) => {
            const value = pair[side]!
            const score = node('span', String(value), value > pair[1 - side]! ? 'won' : '')
            score.setAttribute('aria-label', 'Game ' + (index + 1) + ', ' + value + ' points')
            scores.append(score)
          })
          row.insertBefore(scores, total)
          total.setAttribute('aria-label', entry.games + ' games' + (entry.won ? ', winner' : ''))
        }
        group.append(row)
      }
      if (next) group.append(node('span', 'Winner to ' + (next.label === 'F' ? 'final' : next.label) + ' ›', 'successor'))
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
