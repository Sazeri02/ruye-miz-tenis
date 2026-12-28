import { drawSelection } from './selection'
import { series } from './series'
import { headToHead } from './rival'
import { bracket } from './bracket'
import { matchPanel } from './matchPanel'
import { seasonPanel } from './seasonPanel'
import { rankingTable } from './rankingTable'
import { drawService, type PreparedAppearance } from './appearance'
import { careerHost } from './host'
import type { CareerMatch } from './fixture'
import type { CareerModule } from './index'
import { calendar, createCareer, fatiguePenalty, matchAttributes, nextMatch, prepare, rankingPoints, trainingCost } from './progression'
import type { Attributes, Award, Career, Hand, Practice, Style } from './progression'
import { bindNavigation } from './navigation'
import styles from './desk.css?inline'

import { button, gameScores, node } from './elements'
import { rankPreview, sessionEditor } from './strategy'

function ratings(attributes: Attributes, permanent = attributes) {
  const skills = node('div', '', 'skills')
  for (const skill of Object.keys(attributes) as (keyof Attributes)[]) {
    const item = node('div', skill)
    const value = node('strong', String(attributes[skill]))
    const delta = attributes[skill] - permanent[skill]
    if (delta) value.append(node('small', (delta > 0 ? ' +' : ' −') + Math.abs(delta)))
    item.append(value)
    skills.append(item)
  }
  return skills
}

const awardNames: Record<Award, string> = {
  'first-win': 'First match win', 'first-title': 'First title', 'clean-sweep': 'Title without a lost game',
  'top-ten': 'Top ten', 'number-one': 'Ranked No. 1', specialist: 'Specialist'
}

function weekTrack(state: Career) {
  const track = node('div', '', 'weeks')
  track.setAttribute('role', 'img')
  track.setAttribute('aria-label', 'Week ' + state.week + ' of ' + calendar.length)
  for (const [index, event] of calendar.entries()) {
    const week = node('span')
    week.title = event.name
    if (index + 1 < state.week) week.className = 'complete'
    if (index + 1 === state.week) week.setAttribute('aria-current', 'step')
    track.append(week)
  }
  return track
}

function schedule(state: Career) {
  const list = node('ol', '', 'stops schedule')
  list.setAttribute('aria-label', 'Season schedule')
  calendar.forEach((event, index) => {
    const row = node('li')
    row.tabIndex = 0
    const title = node('div', event.name)
    const week = index + 1
    const result = state.results.find(r => r.week === week && r.season === state.season && r.points)
    let detail: string = event.city
    if (result) detail += ' · ' + (result.won ? 'Champion' : result.round)
    if (week === state.week) {
      row.setAttribute('aria-current', 'step')
      detail += ' · ' + (nextMatch(state)?.round ?? 'Training')
    }
    title.append(node('small', detail))
    row.append(node('span', String(week).padStart(2, '0')), title,
      node('span', result ? '+' + result.points + ' pts' : event.points + ' pts'))
    list.append(row)
  })
  return list
}

function record(state: Career, backup?: () => void) {
  const record = node('div', '', 'record')
  const profile = node('div', '', 'profile-stats')
  const count = (n: number, single: string, plural = single + 's') => n + ' ' + (n === 1 ? single : plural)
  const totals = [count(state.wins, 'win'), count(state.losses, 'loss', 'losses'), count(state.titles, 'title')]
  const player = node('h2', state.player.name)
  player.dir = 'auto'
  profile.append(player, node('p', totals.join(' · ')),
    node('p', rankingPoints(state) + ' ranking points · Best rank ' + state.bestRank),
    ratings(state.attributes), seasonPanel(state))
  const latest = node('div', '', 'recent-list')
  if (state.results.length) latest.append(node('p', 'Latest matches', 'caption'))
  for (const result of state.results.slice(-6).reverse()) {
    const card = node('article', '', result.won ? 'recent-match victory' : 'recent-match')
    const context = 'S' + result.season + ' · ' + calendar[result.week - 1]!.name + ' · ' + result.round
    card.setAttribute('aria-label', context)
    card.tabIndex = 0
    const row = node('div', '', 'meta result')
    row.append(node('span', result.opponent), node('strong', (result.won ? 'W ' : 'L ') + result.games.join('–')))
    card.append(node('small', context), row)
    if (result.card) card.append(gameScores(result.card))
    latest.append(card)
  }
  const awards = node('div', '', 'awards')
  awards.append(node('p', 'Achievements', 'caption'))
  if (state.achievements.length) {
    for (const award of state.achievements) awards.append(node('p', awardNames[award], 'award'))
  } else awards.append(node('p', 'Win a match to earn your first achievement.'))
  if (backup) awards.append(node('p', 'Saved on this device', 'caption'), button('Download backup', backup))
  record.append(profile)
  if (state.results.length) record.append(latest)
  record.append(awards)
  return record
}

export function mountCareerDesk(root: HTMLElement, career: CareerModule, play: (prepared?: PreparedAppearance) => CareerMatch) {
  // Keep the shared result dialog in control. This summary is in the document
  // layer and becomes interactive when the player returns to the court.
  const selection = drawSelection(root.ownerDocument.defaultView)
  const summary = node('aside', '', 'tt-career-summary')
  summary.setAttribute('aria-label', 'Career result')
  summary.hidden = true
  let pending: { id: string, rank: number, points: number } | undefined
  function afterMatch() {
    const state = career.state
    if (!pending || career.active || !state) return
    const result = state.results.at(-1)
    const recorded = result?.id === pending.id
    const rank = 'Rank ' + pending.rank + (pending.rank === state.rank ? '' : ' → ' + state.rank)
    summary.replaceChildren()
    if (recorded) {
      selection.forget()
      const event = calendar[result.week - 1]!
      const outcome = result.won ? (result.points ? 'Champion' : 'Win') : 'Loss'
      summary.append(node('small', event.name + '  /  ' + result.round),
        node('strong', outcome + '  ' + result.games.join('–') + '  ·  ' + result.opponent))
      if (result.card) summary.append(gameScores(result.card))
      const reward = result.points ? result.points + ' event points' : 'Advanced to ' + nextMatch(state)?.round
      summary.append(node('span', reward + '  ·  ' + rank))
      const change = rankingPoints(state) - pending.points
      if (result.points && change !== result.points) {
        const net = change > 0 ? '+' + change : String(change)
        summary.append(node('span', 'Ranking points ' + net + ' after ' + (result.points - change) + ' expired'))
      }
      if (result.points) {
        const next = calendar[state.week - 1]!
        summary.append(node('span', 'Next · ' + next.name + ' · Season ' + state.season, 'next-event'))
      }
    } else {
      summary.append(node('strong', 'Result not recorded'), node('span', 'Return to the fixture to play again.'))
    }
    // Only an attached host can start another fixture without discarding
    // volatile progress. Keep backup and retry available on that route too.
    const persisted = career.status === 'saved' || career.status === 'loaded' || career.status === 'recovered'
    if (!persisted) {
      const recovery = node('div', '', 'recovery')
      recovery.append(button('Download backup', backup), button('Retry save', () => career.retryStorage()))
      summary.append(node('span', 'Unsaved progress. Back up before leaving.'), recovery)
    }
    if (persisted || careerHost(root)) {
      summary.append(button(persisted ? 'Continue career' : 'Continue in this tab', () => {
        const host = careerHost(root)
        if (!host) {
          if (career.retryStorage() === 'saved') location.reload()
          return
        }
        host.setPaused(true)
        pending = undefined
        discardDraw()
        summary.hidden = true
        page = 'Play'
        render()
        desk.showModal()
        navActive()
      }))
    }
    summary.hidden = false
  }
  const desk = node('dialog', '', 'tt-career')
  desk.setAttribute('aria-label', 'Career')
  const section = node('section')
  const alert = node('p', '', 'warning')
  alert.setAttribute('role', 'alert')
  const exit = node('a', 'Exhibition')
  const url = new URL(location.href)
  url.searchParams.delete('career')
  exit.href = url.href
  function heading(kicker: string, title: string, state?: Career) {
    const strip = node('header')
    strip.append(node('span', kicker), exit)
    section.replaceChildren(strip)
    if (state) section.append(weekTrack(state))
    section.append(node('h1', title))
  }
  function backup() {
    const link = node('a')
    const blob = new Blob([career.backup()], { type: 'application/json' })
    link.href = URL.createObjectURL(blob)
    link.download = 'ruye-miz-tenis-career.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 1000)
  }

  function storageNotice() {
    const status = career.status
    const box = node('div', '', 'storage')
    if (status === 'corrupt') {
      box.append(node('p', 'Both saves are damaged. Choose a backup to restore your career.', 'warning'))
    } else if (status === 'conflict' || status === 'unavailable') {
      const text = status === 'conflict' ? 'Another tab changed your save.' : 'Local save unavailable.'
      box.append(node('p', text + ' Progress in this tab may be lost on reload.', 'warning'))
      const actions = node('div', '', 'actions')
      if (career.state) actions.append(button('Download backup', backup))
      actions.append(button('Retry', () => { career.retryStorage(); render(); navActive() }))
      box.append(actions)
    } else if (status === 'recovered') {
      box.append(node('p', 'Recovered your last valid local save. Check your latest results.', 'warning'))
    }
    return box
  }

  function restore() {
    const file = node('input')
    file.type = 'file'
    file.accept = '.json,application/json'
    file.hidden = true
    const choose = button('Restore backup', () => file.click(), 'restore')
    file.onchange = async () => {
      const data = file.files?.[0]
      if (!data) return
      choose.disabled = true
      try {
        const encoded = await data.text()
        if (!file.isConnected) return
        career.recover(encoded)
        alert.textContent = ''
        render()
        navActive()
      } catch {
        alert.textContent = 'Could not restore this backup. Check the file and try again.'
      } finally {
        file.value = ''
        choose.disabled = false
      }
    }
    section.append(file, choose, alert)
  }
  function profile() {
    heading('CAREER   /   PLAYER SETUP', 'Your player')
    section.append(storageNotice())
    if (career.status === 'corrupt') return restore()
    const form = node('form')
    let hand: Hand = 'right'
    let style: Style = 'balanced'
    const label = node('label', 'Player name')
    const name = node('input')
    name.autofocus = true
    name.required = true
    name.placeholder = 'Alex'
    name.autocomplete = 'off'
    name.maxLength = 28
    label.append(name, node('small', 'Press A to use Alex', 'pad-hint'))
    const skills = node('div', '', 'skills')
    const refresh = () => {
      const c = createCareer({ name: 'New player', style, hand })
      skills.replaceChildren(...ratings(c.attributes).children)
    }
    function choices<T extends string>(title: string, options: T[], current: T, select: (value: T) => void) {
      const field = node('fieldset')
      field.append(node('legend', title))
      for (const option of options) {
        const b = button(option, () => {
          select(option)
          for (const other of field.querySelectorAll('button')) other.setAttribute('aria-pressed', String(other === b))
          refresh()
        })
        b.setAttribute('aria-pressed', String(option === current))
        field.append(b)
      }
      return field
    }
    refresh()
    const start = node('button', 'Start career', 'primary')
    start.type = 'submit'
    form.append(label, choices<Hand>('Playing hand', ['left', 'right'], hand, v => hand = v),
      choices<Style>('Style', ['attack', 'balanced', 'control'], style, v => style = v),
      skills, start)
    form.onsubmit = e => {
      e.preventDefault()
      try { career.start({ name: name.value, style, hand }); render(); navActive() }
      catch (error) { alert.textContent = (error as Error).message }
    }
    section.append(form)
    restore()
  }
  function navActive() {
    section.querySelector<HTMLElement>('nav [aria-current]')?.focus({ preventScroll: true })
  }
  const pages = ['Play', 'Calendar', 'Record'] as const
  let page: typeof pages[number] = 'Play'
  let planning = false
  const prepareDraw = drawService(root, career)
  let operation: AbortController | undefined
  let appearance: PreparedAppearance | undefined
  let drawError = false
  let exploring = false

  function backToFixture() {
    exploring = false
    render()
    section.querySelector<HTMLButtonElement>('.draw-details')?.focus()
  }
  function returnToSchedule() {
    selection.forget()
    discardDraw()
    render()
    navActive()
  }
  function discardDraw() {
    operation?.abort()
    operation = undefined
    appearance = undefined
    exploring = false
    drawError = false
  }
  async function requestDraw() {
    if (!prepareDraw || operation) return
    drawError = false
    const current = operation = new AbortController()
    render()
    section.querySelector<HTMLButtonElement>('.draw')?.focus()
    try {
      const prepared = await prepareDraw(current.signal)
      if (current.signal.aborted) return
      appearance = prepared
    } catch {
      if (current.signal.aborted) return
      operation = undefined
      drawError = true
    }
    if (page === 'Play') {
      render()
      section.querySelector<HTMLButtonElement>('.primary, .draw')?.focus()
    }
  }
  function render() {
    const state = career.state
    if (!state) return profile()
    const event = calendar[state.week - 1]!
    heading('SEASON ' + state.season + '   /   WEEK ' + state.week, event.name, state)
    const line = node('div', '', 'meta location')
    line.append(node('span', event.city + ' · ' + event.points + ' pts for title'), node('b', 'Rank ' + state.rank))
    const energy = node('progress')
    const fatigue = fatiguePenalty(state)
    if (fatigue) {
      energy.className = 'tired'
      energy.setAttribute('aria-valuetext', state.energy + ' of 100. Fatigue lowers each rating by ' + fatigue + '.')
    }
    energy.max = 100
    energy.value = state.energy
    energy.setAttribute('aria-label', 'Energy')
    const nav = node('nav')
    nav.setAttribute('aria-label', 'Career sections')
    for (const name of pages) {
      const item = button(name, () => {
        page = name
        exploring = false
        planning = false
        render()
        navActive()
      })
      if (name === page) item.setAttribute('aria-current', 'page')
      nav.append(item)
    }
    section.append(line, nav, storageNotice())
    desk.scrollTop = 0
    if (page === 'Calendar') return section.append(rankPreview(state), rankingTable(state), schedule(state))
    if (page === 'Record') {
      const saved = career.status === 'saved' || career.status === 'loaded' || career.status === 'recovered'
      return section.append(record(state, saved ? backup : undefined))
    }
    const match = appearance?.fixture ?? nextMatch(state)
    if (match) {
      if (drawError) {
        section.append(node('p', career.hasDraw ? 'Could not load the draw. Your bracket is still saved.' :
          'Draw unavailable. Play the scheduled fixture or retry.', 'warning'))
      }
      if (operation && !appearance) {
        const status = node('p', 'Preparing the other tables…')
        status.setAttribute('role', 'status')
        section.append(status, button('Cancel', returnToSchedule, 'draw'))
        return
      }
      if (career.hasDraw && !appearance) {
        section.append(node('h2', state.player.name), node('p', match.round + '  ·  Saved draw', 'caption'))
        if (prepareDraw) section.append(button('Resume draw', requestDraw, 'draw'))
        else section.append(node('p', 'Tournament support is needed to resume this bracket.', 'warning'))
        return
      }
      if (appearance && exploring) {
        section.append(bracket(appearance, backToFixture))
        return
      }
      const fixture = node('div', '', 'fixture')
      const controls = node('div', '', 'match-controls')
      const info = node('div', '', 'meta')
      info.append(node('span', 'Match ratings', 'caption'), node('span', 'Energy ' + state.energy + ' / 100'))
      controls.append(info, energy, ratings(match.attributes, state.attributes))
      fixture.append(matchPanel(state, match, appearance), controls)
      section.append(fixture)
      const meetings = headToHead(state, match.opponent)
      if (meetings) controls.append(series(meetings))
      if (appearance) controls.append(button('Seeded draw · 8 players', () => {
        exploring = true
        render()
        section.querySelector<HTMLButtonElement>('.bracket .back')?.focus()
      }, 'draw-details'))
      const launch = button('Play match', () => {
        try {
          const fixture = play(appearance)
          if (appearance) selection.remember(state)
          else selection.forget()
          pending = { id: fixture.id, rank: state.rank, points: rankingPoints(state) }
          desk.close()
        } catch {
          alert.textContent = 'Match unavailable. Try again when the court is ready.'
          section.append(alert)
        }
      }, 'primary')
      const actions = node('div', '', 'match-actions')
      actions.append(launch)
      controls.append(actions)
      if (prepareDraw && !state.round) {
        actions.append(appearance
          ? button('Return to schedule', returnToSchedule, 'draw')
          : button('Enter seeded draw', requestDraw, 'draw'))
      }
      return
    }
    if (planning) {
      const editor = sessionEditor(state, sessions => {
        if (sessions && career.state === state) career.trainPlan(sessions)
        planning = false
        render()
        navActive()
      })
      section.append(editor)
      editor.querySelector<HTMLButtonElement>('button:enabled:not([hidden])')?.focus({ preventScroll: true })
      return
    }
    const training = node('div', '', 'training')
    const intro = node('div', '', 'training-info')
    const player = node('div', '', 'meta')
    const name = node('h2', state.player.name)
    name.dir = 'auto'
    player.append(name, node('span', state.sessions === 1 ? '1 session left' : '2 sessions left'))
    const meter = node('div', '', 'meta energy')
    meter.append(node('span', 'Energy ' + state.energy + ' / 100'), energy)
    intro.append(player, meter)
    const drills = node('div', '', 'drills')
    const columns = node('div', '', 'columns')
    columns.append(node('span', 'Practice'), node('span', 'Rating'), node('span', 'Energy'))
    drills.append(columns)
    const current = matchAttributes(state)
    for (const practice of Object.keys(trainingCost) as Practice[]) {
      const title = practice[0]!.toUpperCase() + practice.slice(1)
      const drill = button('', () => { career.train(practice); render(); navActive() }, 'drill')
      drill.append(node('b', title))
      try {
        const result = prepare(state, practice)
        const rating = practice === 'rest' ? 'Recovery' :
          current[practice] + ' → ' + matchAttributes(result)[practice]
        const after = node('span', String(result.energy), fatiguePenalty(result) ? 'low' : '')
        const change = result.energy - state.energy
        if (change) after.append(node('small', ' (' + (change > 0 ? '+' : '−') + Math.abs(change) + ')'))
        drill.append(node('span', rating), after)
      } catch {
        drill.disabled = true
        const low = state.energy < trainingCost[practice]
        drill.append(node('span', low ? 'Need ' + trainingCost[practice] : 'At peak'), node('span', '—'))
      }
      drills.append(drill)
    }
    training.append(intro, drills, button('Plan sessions', () => { planning = true; render() }, 'plan'),
      node('p', 'Below 75 energy, fatigue reduces match ratings.', 'hint'))
    section.append(training)
  }
  desk.append(node('style', styles), section)
  root.append(desk, summary)
  root.addEventListener('careerchange', afterMatch)
  render()
  function back() {
    if (page !== 'Play') return
    if (exploring) return backToFixture()
    if (operation && !appearance) return returnToSchedule()
    if (!planning) return
    planning = false
    render()
    section.querySelector<HTMLElement>('button.plan')?.focus()
  }
  desk.oncancel = e => { e.preventDefault(); back() }
  const frame = bindNavigation(desk, summary, back)
  desk.showModal()
  if (prepareDraw && selection.shouldResume(career.state)) void requestDraw()
  else navActive()
  return {
    frame,
    dispose() {
      root.removeEventListener('careerchange', afterMatch)
      discardDraw()
      summary.remove()
      desk.remove()
    }
  }
}
