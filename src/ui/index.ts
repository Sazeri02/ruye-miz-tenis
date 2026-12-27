import { serveFeedback } from './serve'
import { careerFeed } from './career'
import { circuit, type Appearance } from './circuit'
import { MatchStatistics } from './statistics'
import { createMenu, type MatchActions } from './menu'
import type { Side, StudioContext, StudioModule } from '../contracts'
import { createBoard, element, label } from './board'
import type { Pair, Score } from './score'
import css from './hud.css?inline'

// A host can delegate tournament setup to this module with one shared actions object.
export const handlesTournament = true

export interface UIOptions {
  /** Host engine readiness. Set false to suppress tournament launch on calibration builds. */
  competition?: boolean
  /** Public event description, e.g. the tournament round. */
  eventTitle?: string
  round?: string
  actions?: MatchActions
  names?: Pair<string>
  /** Explicit broadcast labels. Full names remain in the menu and live region. */
  shortNames?: Pair<string>
  bestOf?: number
  /** Native exhibition pressure calls. Only explicit fixtures show the format badge. */
  exhibitionBestOf?: number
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
  // Some hosts send the tournament's combined event and round as a single title.
  const round = options.round ?? options.eventTitle?.match(/ · ([^·]+)$/u)?.[1]?.trim()
  if (round && options.eventTitle) {
    eventBug.classList.add('tt-circuit')
    eventBug.title = options.eventTitle
    eventBug.setAttribute('aria-label', options.eventTitle)
    label(eventTitle, round)
  }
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
  // Transitional hosts with installMatchMenu own their own session and append a launch
  // action. Do not open a second slot. An explicit capability flag opts into this UI.
  const hostAdapter = import.meta.glob('../app/tournamentHost.ts')
  const enabled = options.competition ?? !Object.keys(hostAdapter).length
  const careerDesk = !!ctx.root.querySelector('dialog.tt-career')
  const originalBestOf = options.bestOf ?? options.exhibitionBestOf
  const score: Score = {
    points: [0, 0], games: [0, 0], server: 0,
    bestOf: originalBestOf, target: options.target,
  }
  let title = options.eventTitle?.trim()
  function apply(match: Appearance | null) {
    title = match?.eventTitle ?? options.eventTitle?.trim()
    if (!match) {
      names.splice(0, 2, ...original)
      labels.splice(0, 2, ...(options.shortNames ?? original))
      board.rename()
      score.bestOf = originalBestOf
      score.target = options.target
      eventBug.removeAttribute('title')
      eventBug.removeAttribute('aria-label')
      eventBug.classList.remove('tt-circuit')
      label(eventTitle, options.eventTitle?.trim() || 'Exhibition')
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
  }
  const season = !enabled || careerDesk ? undefined : circuit(ctx.root, actions, apply)
  const career = careerFeed(ctx.root, hud, actions, apply)
  if (!title && (season || career?.available)) label(eventTitle, 'Exhibition')
  const feedback = serveFeedback(ctx.canvas)
  const menu = createMenu(hud, names, actions, stats, labels, season, () => title, career, feedback.tap)

  const coarse = matchMedia('(any-pointer: coarse)')
  let charging = false
  let remaining = 0
  let winner: Side | undefined
  let previousTick = -1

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
      const reset = state.tick < previousTick
      if (reset) remaining = 0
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
      menu.update(score, state.phase === 'ready' && !charging && !title && !stats.hasPoints, coarse.matches)
      const canServe = state.phase === 'ready' && state.server === 0
      const retry = feedback.retry(canServe, reset)
      const serve = charging ? 'Release' : retry ? 'Serve again' :
        coarse.matches ? (feedback.tap ? 'Tap Serve' : 'Your serve') :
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
      career?.dispose()
      season?.dispose()
      menu.dispose()
      board.dispose()
      hud.remove()
    },
  }
}
