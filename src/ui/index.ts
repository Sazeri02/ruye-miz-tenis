import { circuit } from './circuit'
import { MatchStatistics } from './statistics'
import { createMenu, type MatchActions } from './menu'
import type { Side, StudioContext, StudioModule } from '../contracts'
import { createBoard, element, label } from './board'
import { stakes, type Pair, type Score } from './score'
import css from './hud.css?inline'

export interface UIOptions {
  /** Public event description, e.g. the tournament round. */
  eventTitle?: string
  actions?: MatchActions
  names?: Pair<string>
  /** Explicit broadcast labels. Full names remain in the menu and live region. */
  shortNames?: Pair<string>
  bestOf?: number
  target?: number
}

export function createModule(ctx: StudioContext, options: UIOptions = {}): StudioModule {
  const original = options.names ?? ['Player 1', 'Player 2']
  const names: [string, string] = [...original]
  const labels: [string, string] = [...(options.shortNames ?? names)]
  const hud = element('div', 'tt-hud')
  const board = createBoard(names, labels)
  const eventBug = element('div', 'tt-event')
  const mark = element('span', 'tt-mark', 'RMT')
  mark.setAttribute('aria-label', 'Ruye Miz Tenis')
  const eventTitle = element('bdi', '', options.eventTitle?.trim() || 'Singles')
  eventBug.append(mark, eventTitle)
  const format = element('span', 'tt-format', options.bestOf ? 'Best of ' + options.bestOf : '')
  format.hidden = !options.bestOf
  eventBug.append(format)
  const flash = element('div', 'tt-flash')
  flash.setAttribute('role', 'status')
  flash.hidden = true
  board.board.hidden = true
  hud.append(element('style', '', css), eventBug, board.board, flash)
  ctx.root.append(hud)
  const stats = new MatchStatistics()
  const actions = options.actions ?? {}
  const season = circuit(ctx.root, actions, match => {
    if (!match) {
      names.splice(0, 2, ...original)
      labels.splice(0, 2, ...(options.shortNames ?? original))
      board.rename()
      score.bestOf = options.bestOf
      score.target = options.target
      eventBug.removeAttribute('title')
      eventBug.removeAttribute('aria-label')
      eventBug.classList.remove('tt-circuit')
      label(eventTitle, options.eventTitle?.trim() || 'Singles')
      label(format, options.bestOf ? 'Best of ' + options.bestOf : '')
      format.hidden = !options.bestOf
      return
    }
    names.splice(0, 2, ...match.names)
    labels.splice(0, 2, ...match.names)
    board.rename()
    score.bestOf = match.bestOf
    score.target = 11
    eventBug.title = match.eventTitle
    eventBug.setAttribute('aria-label', match.eventTitle + ', best of ' + match.bestOf)
    eventBug.classList.add('tt-circuit')
    label(eventTitle, match.round)
    label(format, 'Best of ' + match.bestOf)
    format.hidden = false
  })
  const menu = createMenu(hud, names, actions, stats, labels, season)

  const coarse = matchMedia('(any-pointer: coarse)')
  let charging = false
  let remaining = 0
  let winner: Side | undefined
  let previousTick = -1
  const score: Score = {
    points: [0, 0], games: [0, 0], server: 0,
    bestOf: options.bestOf, target: options.target,
  }

  return {
    input(command, state) {
      // Run after controls. The UI must never consume or rewrite a serve.
      charging = state.phase === 'ready' && command.power > 0 && !command.serve
    },
    event(event, state) {
      stats.observe(event, state.score)
      if (event.kind === 'match') winner = event.side
      if (event.kind !== 'let' && event.kind !== 'point' && event.kind !== 'game') return
      flash.classList.toggle('tt-point', event.kind === 'point')
      remaining = event.kind === 'game' ? 2.4 : 1.4
      label(flash, event.kind === 'let' ? 'Let · Serve again' :
        (event.kind === 'point' ? 'Point' : 'Game') + ' · ' + names[event.side])
      flash.hidden = false
    },
    frame(state, dt) {
      if (state.tick < previousTick) remaining = 0
      previousTick = state.tick
      stats.clock(state.tick)
      if (state.phase !== 'match') winner = undefined
      else if (winner === undefined && state.games[0] !== state.games[1]) {
        winner = state.games[0] > state.games[1] ? 0 : 1
      }
      score.points = state.score
      score.games = state.games
      score.server = state.server
      score.betweenGames = state.phase === 'game'
      score.winner = winner
      board.update(score)
      menu.update(score)
      const canServe = state.phase === 'ready' && state.server === 0 && !stakes(score)
      const serve = charging ? 'Release' : coarse.matches ? 'Your serve' :
        menu.controller ? 'Serve · RB' : 'Serve · Space'
      board.prompt(canServe ? serve : '')

      if (board.board.hidden) board.board.hidden = false
      if (winner !== undefined) {
        remaining = 0
        if (flash.classList.contains('tt-point')) flash.classList.remove('tt-point')
        label(flash, names[winner] + ' wins')
        if (flash.hidden) flash.hidden = false
      } else {
        remaining = state.phase === 'rally' ? 0 : Math.max(0, remaining - dt)
        if (!remaining && !flash.hidden) flash.hidden = true
      }
    },
    dispose() {
      season?.dispose()
      menu.dispose()
      hud.remove()
    },
  }
}
