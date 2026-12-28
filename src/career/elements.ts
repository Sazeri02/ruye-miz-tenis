import type { Games } from './progression'

export function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string) {
  const el = document.createElement(tag)
  if (text) el.textContent = text
  if (className) el.className = className
  return el
}
export function button(label: string, action: () => void, className = '') {
  const control = node('button', label, className)
  control.type = 'button'
  control.onclick = action
  return control
}

export function gameScores(card: readonly Games[]) {
  const scores = node('small', '', 'series-scores')
  scores.setAttribute('role', 'list')
  scores.setAttribute('aria-label', 'Game scores, your score first')
  card.forEach(([you, rival], index) => {
    const game = node('span')
    game.setAttribute('role', 'listitem')
    game.setAttribute('aria-label', 'Game ' + (index + 1) + (you > rival ? ', won ' : ', lost ') + you + ' to ' + rival)
    game.append(you > rival ? node('b', String(you)) : String(you), '–',
      rival > you ? node('b', String(rival)) : String(rival))
    scores.append(game)
  })
  return scores
}
