import { fitIdentity } from './identity'
import { gameNumber, scoreStatus, spokenScore, type Pair, type Score } from './score'
import type { Side } from '../contracts'

export function label(element: HTMLElement, value: string) {
  if (element.textContent !== value) element.textContent = value
}

export function element<K extends keyof HTMLElementTagNameMap>(
  tag: K, className = '', text = '',
) {
  const node = document.createElement(tag)
  node.className = className
  if (text) node.textContent = text
  return node
}

function scoreRow() {
  const row = element('div', 'tt-row')
  const name = element('bdi', 'tt-name')
  const service = element('span', 'tt-serve')
  const games = element('span', 'tt-games')
  const points = element('strong', 'tt-points')
  row.append(name, service, games, points)
  return { row, name, games, points }
}

export function createBoard(names: Pair<string>, shortNames: Pair<string> = names) {
  const board = element('section', 'tt-board')
  board.setAttribute('aria-label', 'Scoreboard')
  const display = element('div', 'tt-display')
  display.setAttribute('aria-hidden', 'true')
  const heading = element('div', 'tt-heading')
  const context = element('div', 'tt-context')
  // Compact headers can show G02 without dropping the game on a critical serve.
  const game = element('span', 'tt-game', 'G')
  const number = element('span')
  game.append(element('span', 'tt-game-long', 'ame '), number)
  const serve = element('span', 'tt-cue')
  const status = element('span', 'tt-stakes')
  const help = element('span', 'tt-hint')
  context.append(game, serve, status, help)
  heading.append(context, element('span', 'tt-column', 'G'), element('span', 'tt-column', 'Pts'))
  const rows = [scoreRow(), scoreRow()] as const
  let previous: Score | undefined
  function fit() {
    const labels = shortNames.map((name, index) => name.trim() || names[index])
    rows.forEach(({ name }, index) => fitIdentity(name, labels[index], labels[1 - index]))
  }
  // Recheck only when a score column, display preference or viewport changes size.
  const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : undefined
  rows.forEach(row => sizes?.observe(row.name))
  function rename() {
    previous = undefined
    for (const side of [0, 1] as const) {
      rows[side].name.title = names[side]
    }
    fit()
  }
  rename()
  const spoken = element('div', 'tt-sr')
  const live = element('div')
  const feedback = element('div')
  for (const region of [live, feedback]) {
    region.setAttribute('role', 'status')
    region.setAttribute('aria-atomic', 'true')
    spoken.append(region)
  }
  display.append(heading, rows[0].row, rows[1].row)
  board.append(display, spoken)

  // The host may mutate its frame object. Cache the values, never the reference.
  function update(score: Score) {
    const { server, games, points, winner, bestOf, target } = score
    if (previous && previous.server === server && previous.winner === winner &&
        previous.betweenGames === score.betweenGames && previous.bestOf === bestOf && previous.target === target &&
        previous.games[0] === games[0] && previous.games[1] === games[1] &&
        previous.points[0] === points[0] && previous.points[1] === points[1]) return
    label(number, String(gameNumber(score)).padStart(2, '0'))
    const call = scoreStatus(score)
    label(status, call.label)
    const paint = (side: Side) => {
      const row = rows[side]
      label(row.games, String(games[side]))
      label(row.points, String(points[side]))
      row.row.classList.toggle('tt-serving', winner === undefined && !score.betweenGames && server === side)
      row.row.classList.toggle('tt-at-point', call.side === side)
      row.row.classList.toggle('tt-winner', winner === side)
    }
    paint(0)
    paint(1)
    label(live, spokenScore(score, names, call))
    previous = { ...score, games: [...games], points: [...points] }
  }
  let cue = ''
  let hint: { cue: string; spoken: string } | undefined
  function prompt(value: string, nextHint?: typeof hint) {
    if (nextHint && status.textContent) nextHint = undefined
    if (cue === value && hint === nextHint) return
    // Keep the score announcement intact while explaining a retry or return.
    label(feedback, value === 'Serve again' ? 'Serve again. The last input arrived late.' : nextHint?.spoken ?? '')
    hint = nextHint
    label(help, hint?.cue ?? '')
    cue = value
    label(serve, value)
  }
  return { board, update, prompt, rename, dispose: () => sizes?.disconnect() }
}
