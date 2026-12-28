import { menuIcon, type MenuIcon } from './menuIcon'
import type { CareerFeed } from './career'
import { fixturePreview } from './fixture'
import type { Circuit } from './circuit'
import type { MatchStatistics } from './statistics'
import { replayControls, type Review } from './replay'
import { preferences } from './preferences'
import { menuPads, neighbor, type Direction } from './navigation'
import { element, label } from './board'
import type { Pair, Score } from './score'

/** Only the host can suspend stepping or reset the engine. */
export interface MatchActions {
  setPaused?(paused: boolean): void
  restart?(engineSeed?: number): void
}

function button(text: string, action: () => void, className = '') {
  const node = element('button', className, text)
  node.type = 'button'
  node.onclick = action
  return node
}

function homeButton(icon: MenuIcon, text: string, action: () => void, primary = false) {
  const node = button(text, action, primary ? 'tt-primary' : '')
  node.prepend(menuIcon(icon))
  return node
}

export function createMenu(
  hud: HTMLElement, names: Pair<string>, actions: MatchActions & { review?: Review }, stats: MatchStatistics,
  shortNames: Pair<string>, season?: Circuit, eventTitle?: () => string | undefined, career?: CareerFeed, tap = false,
) {
  const prefs = preferences(hud)
  const dialog = element('dialog', 'tt-menu')
  const mount = button('', toggle, 'tt-open')
  mount.setAttribute('aria-haspopup', 'dialog')
  mount.setAttribute('aria-keyshortcuts', 'Escape')
  const launcher = element('span', 'tt-launch-label')
  launcher.hidden = true
  mount.append(launcher)
  mount.setAttribute('aria-label', actions.setPaused ? 'Pause match' : 'Match menu')
  mount.dataset.icon = actions.setPaused ? 'pause' : 'menu'
  mount.title = mount.getAttribute('aria-label') + ' (Esc)'
  const kicker = element('div', 'tt-kicker')
  const title = element('h2')
  const body = element('div', 'tt-body')
  const list = element('div', 'tt-actions')
  const summary = element('table', 'tt-summary')
  summary.setAttribute('aria-label', 'Match score')
  const header = summary.createTHead().insertRow()
  for (const name of ['Player', 'Games', 'Points']) {
    const column = element('th', '', name)
    column.scope = 'col'
    header.append(column)
  }
  const scores = summary.createTBody()
  const rows = names.map(name => {
    const row = scores.insertRow()
    const player = element('th')
    player.scope = 'row'
    const identity = element('bdi', '', name)
    player.append(identity)
    row.append(player)
    return { identity, games: row.insertCell(), points: row.insertCell() }
  })
  const panel = element('div', 'tt-panel')
  const context = element('div', 'tt-context')
  const mark = element('span', 'tt-mark', 'RMT')
  mark.setAttribute('aria-hidden', 'true')
  context.append(mark, kicker)
  panel.append(context, title, body)
  const hints = element('div', 'tt-hints')
  for (const [keys, pad, action] of [['Tab', 'D-pad', 'Move'], ['Enter', 'A', 'Select'], ['Esc', 'B', 'Close']]) {
    const hint = element('span')
    hint.append(element('kbd', '', keys), element('kbd', '', pad), action)
    hints.append(hint)
  }
  dialog.append(panel, list, hints)
  hud.append(mount, dialog)

  // Rotation or a virtual keyboard can put a focused action below the fold.
  const bounds = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
    const active = document.activeElement
    if (dialog.open && active && dialog.contains(active) && dialog.scrollHeight > dialog.clientHeight) {
      active.scrollIntoView({ block: 'nearest' })
    }
  }) : undefined
  bounds?.observe(dialog)

  let result: Score['winner']
  let paused = false
  let previous: HTMLElement | null = null
  let page: 'match' | 'restart' | 'guide' | 'settings' | 'stats' | 'circuit' | 'leave' | 'replace' | 'career' | 'registration' | 'replay' | 'draw' = 'match'
  let statsIndex = 0
  let replayIndex = 0
  let lastColumn = 0

  function screen(name: string, content: HTMLElement, buttons: HTMLButtonElement[], focus = 0) {
    lastColumn = 0
    label(title, name)
    dialog.dataset.page = page === 'match' && career?.active ? 'careerMatch' : page
    dialog.classList.toggle('tt-home', page === 'match')
    dialog.setAttribute('aria-label', name)
    body.replaceChildren(content)
    list.replaceChildren(...buttons)
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
    buttons[focus].focus()
  }

  function addReview(buttons: HTMLButtonElement[], primary = false) {
    if (!stats.hasPoints) return
    statsIndex = buttons.length
    buttons.push(homeButton('stats', 'Match stats', () => review(), primary))
    const replay = actions.review
    const clip = replay?.prepare()
    if (!replay || !clip || !actions.setPaused) return
    replayIndex = buttons.length
    buttons.push(button('Replay last point', () => {
      page = 'replay'
      // The result modal normally leaves the completed match clock running.
      if (!paused) actions.setPaused?.(true)
      const { content, buttons } = replayControls(replay, clip, shortNames, button, back)
      screen('Point replay', content, buttons)
    }))
  }

  function review(offset = 0) {
    page = 'stats'
    const report = stats.read()
    const points = report.players[0].won + report.players[1].won
    label(kicker, points + (points === 1 ? ' point recorded' : ' points recorded'))
    const content = element('div', 'tt-report')
    const table = element('table', 'tt-summary tt-breakdown')
    table.setAttribute('aria-label', 'Observed points and paddle contacts')
    const top = table.createTHead().insertRow()
    for (const [index, name] of ['Recorded', ...shortNames].entries()) {
      const th = element('th')
      th.scope = 'col'
      th.append(element('bdi', '', name))
      if (index) th.setAttribute('aria-label', names[index - 1])
      top.append(th)
    }
    const rows = table.createTBody()
    type Player = typeof report.players[number]
    function metric(name: string, format: (player: Player) => string) {
      const row = rows.insertRow()
      const th = element('th', '', name)
      th.scope = 'row'
      row.append(th)
      for (const p of report.players) {
        const cell = row.insertCell()
        cell.textContent = format(p)
        if (cell.textContent === '—') cell.setAttribute('aria-label', 'No sample')
      }
    }
    metric('Points won', p => String(p.won))
    metric('Won on serve', p => p.services ? p.serviceWins + '/' + p.services : '—')
    metric('Fastest shot', p => p.fastest ? Math.round(p.fastest * 3.6) + ' km/h' : '—')
    content.append(table)
    if (report.longest) content.append(element('p', 'tt-longest',
      'Longest rally · ' + report.longest + (report.longest === 1 ? ' shot' : ' shots')))
    const pageSize = 3
    const pages = Math.ceil(report.games.length / pageSize)
    const controls = [button('Back', back, 'tt-primary')]
    if (pages > 1) {
      const next = offset + pageSize < report.games.length ? offset + pageSize : 0
      controls.push(button(next ? 'More games' : 'First games', () => {
        review(next)
        list.querySelectorAll('button')[1].focus()
      }))
    }
    screen('Match stats', content, controls)
    if (report.games.length) {
      const games = element('div', 'tt-games-report')
      const end = Math.min(report.games.length, offset + pageSize)
      const range = end === offset + 1 ? 'Game ' + end : 'Games ' + (offset + 1) + '–' + end
      const heading = pages > 1 ? range + ' of ' + report.games.length : 'Completed games'
      games.append(element('h3', '', heading))
      report.games.slice(offset, offset + pageSize).forEach(([a, b], index) => {
        const row = element('div', 'tt-result-row')
        const winner = a > b ? names[0] : names[1]
        row.append(element('span', '', 'G' + (offset + index + 1)),
          element('bdi', '', winner), element('strong', '', Math.max(a, b) + '–' + Math.min(a, b)))
        games.append(row)
      })
      list.prepend(games)
    }
  }

  let careerIndex = 0
  function addCareer(buttons: HTMLButtonElement[]) {
    if (career?.active) {
      careerIndex = buttons.length
      const name = result === undefined ? 'Leave fixture' : 'Continue career'
      buttons.push(homeButton(result === undefined ? 'leave' : 'career', name, () => {
        page = 'career'
        label(kicker, eventTitle?.() || 'Career')
        const pending = result === undefined
        const outcome = pending ? undefined : career.outcome()
        const message = pending
          ? 'The current score will be lost. Return to your career to play this fixture again.'
          : outcome ? 'Up next · Season ' + outcome.season + ', week ' + outcome.week
            : 'Result not recorded. Return to your career to replay this fixture.'
        const note = element('p', '', message)
        const recap = element('div')
        if (outcome) {
          const rewards = element('div', 'tt-rewards')
          rewards.append(element('strong', '', outcome.award), element('span', '', outcome.rank))
          recap.append(rewards)
        }
        recap.append(note)
        const backup = button('Download backup', () => {
          if (!career.download()) label(note, 'The backup could not be created. Keep this tab open and retry the save.')
        })
        const save = button('Return to career', () => {
          const status = career.resume()
          if (status === 'saved') return
          note.setAttribute('role', 'alert')
          label(note, status === 'conflict'
            ? 'The saved career changed or is damaged. No results were replaced. Download a backup before leaving.'
            : 'Could not save. Keep this tab open, allow site storage or free up space and retry.')
          if (!backup.isConnected) list.append(backup)
          label(save, 'Retry save')
          save.focus()
        }, pending ? '' : 'tt-primary')
        screen(pending ? 'Leave this fixture?' : 'Career result', recap, [
          button(pending ? 'Keep playing' : 'Keep results', back, pending ? 'tt-primary' : ''), save,
        ], pending ? 0 : 1)
      }))
      return
    }
    if (!career?.available || !actions.restart || season?.participating || season?.active) return
    careerIndex = buttons.length
    buttons.push(homeButton('career', 'Career', () => {
      page = 'career'
      const profile = career.profile
      const panel = element('div', 'tt-guide')
      label(kicker, profile ? 'Season ' + profile.season + '  /  Week ' + profile.week : 'Player career')
      if (profile) {
        const player = element('div', 'tt-rewards')
        player.append(element('bdi', '', profile.name), element('span', '', 'Rank ' + profile.rank))
        panel.append(player)
      }
      const prompt = profile
        ? 'Continue training and review your record on this device.'
        : 'Create a player, train and enter your first event, or restore a backup.'
      panel.append(element('p', '', prompt + (result === undefined ? ' This ends the exhibition.' : '')))
      screen(profile ? 'Resume career?' : 'Open career?', panel, [
        button(result === undefined ? 'Keep playing' : 'Keep results', back, 'tt-primary'),
        button(profile ? 'Resume career' : 'Open career', career.openDesk),
      ])
    }))
  }

  let circuitIndex = 0
  let request = 0
  function addCircuit(buttons: HTMLButtonElement[]) {
    if (!season || career?.active) return
    circuitIndex = buttons.length
    const exhibition = () => {
      season.exhibition()
      paused = false
      close()
    }
    if (season.active) {
      buttons.push(homeButton('leave', 'Leave fixture', () => {
        page = 'leave'
        label(kicker, 'Circuit  /  Exhibition')
        screen('Leave this fixture?', element('p', '',
          'This score will be lost. Completed fixtures stay saved. Resume this fixture later from its first serve.'), [
          button('Stay in fixture', back, 'tt-primary'),
          button('Start exhibition', exhibition),
        ])
      }))
    } else {
      buttons.push(homeButton('cup', 'Tournament', verifyTables))
      if (season.participating) buttons.push(homeButton('play', 'Start exhibition', exhibition))
    }
  }

  async function verifyTables() {
    if (!season) return
    page = 'circuit'
    const ticket = ++request
    label(kicker, 'Tournament  /  Singles')
    const status = element('p', '', 'Checking tournament availability on this device.')
    status.setAttribute('role', 'status')
    screen('Checking tables', status, [button('Cancel', back)])
    try {
      await season.check()
      if (request === ticket) tournament()
    } catch {
      if (request !== ticket) return
      screen('Tournament unavailable', element('p', '',
        'The other tables could not start. Try again or return to the current match.'), [
        button('Retry', verifyTables, 'tt-primary'), button('Back', back),
      ])
    }
  }

  function register(current: string) {
    if (!season) return
    page = 'registration'
    label(kicker, 'Circuit entry')
    const field = element('div', 'tt-registration')
    const caption = element('label', '', 'Player name')
    const input = element('input')
    input.type = 'text'
    input.value = current
    input.dir = 'auto'
    input.autocomplete = 'off'
    input.maxLength = 56
    input.enterKeyHint = 'done'
    const help = 'Up to 28 characters. Once you start, the name applies to all three events.'
    const note = element('span', '', help)
    note.id = 'tt-entry-guidance'
    input.id = 'tt-entry-name'
    caption.htmlFor = input.id
    input.setAttribute('aria-describedby', note.id)
    field.append(caption, input, note)
    input.oninput = () => {
      if (!input.hasAttribute('aria-invalid')) return
      input.removeAttribute('aria-invalid')
      note.removeAttribute('role')
      label(note, help)
    }
    const done = () => {
      tournament()
      list.querySelector<HTMLButtonElement>('.tt-edit')?.focus()
    }
    const save = () => {
      const issue = season.rename(input.value)
      if (issue) {
        note.setAttribute('role', 'alert')
        label(note, issue)
        input.setAttribute('aria-invalid', 'true')
        input.focus()
        input.select()
      } else done()
    }
    input.onkeydown = event => {
      if (event.key !== 'Enter' || event.isComposing) return
      event.preventDefault()
      if (!event.repeat) save()
    }
    const buttons = [button('Use name', save, 'tt-primary'), button('Cancel', done)]
    const saved = career?.profile
    if (saved) {
      const copy = button('Use career name', () => {
        input.value = saved.name
        save()
      }, 'tt-profile')
      copy.title = saved.name
      buttons.push(copy)
    }
    const usingPad = dialog.classList.contains('tt-pad')
    screen('Change name', field, buttons, usingPad && saved ? 2 : 0)
    if (!usingPad) {
      input.focus()
      input.select()
    }
  }

  function tournament(failure = '') {
    if (!season) return
    page = 'circuit'
    const view = season.read()
    label(kicker, view.issue ? 'Tournament  /  Save paused' : 'Circuit  /  Stop ' + view.number + ' of 3')
    const { content, label: start } = fixturePreview(view)
    const buttons: HTMLButtonElement[] = []
    if (view.retry) buttons.push(button('Retry save', () => {
      try { season.retry() } catch { tournament('Still unable to save. Make room and try again.'); return }
      tournament()
    }, 'tt-primary'))
    const launch = async (replace = false) => {
      const ticket = ++request
      const pending = element('div', 'tt-guide')
      const status = element('p', '', 'Preparing your match')
      status.setAttribute('role', 'status')
      const meter = element('progress', 'tt-progress')
      meter.setAttribute('aria-label', 'Completed matches')
      pending.append(status, meter)
      screen('Preparing tables', pending, [button('Cancel', back)])
      try {
        const started = await season.advance((count, total) => {
          if (request !== ticket) return
          meter.max = total
          meter.value = count
          label(status, count + ' of ' + total + ' matches recorded')
        }, replace)
        if (request !== ticket) return
        if (started) {
          paused = false
          close()
        } else tournament()
      } catch {
        if (request === ticket) tournament(season.read().issue ? '' : 'The next fixture could not be prepared. Try again.')
      }
    }
    if (start) buttons.push(button(start, () => launch(), 'tt-primary'))
    if (view.fresh && !view.issue) {
      buttons.push(button('Change name', () => register(view.player.name), 'tt-edit'))
    }
    if (view.canReplace) buttons.push(button('New circuit', () => {
      page = 'replace'
      label(kicker, 'Tournament  /  Singles')
      const prompt = element('p', '', 'This replaces all three saved events and starts a new match as ')
      prompt.append(element('bdi', '', view.player.name), '.')
      screen('Replace this circuit?', prompt, [
        button('Keep results', back, 'tt-primary'),
        button('Replace circuit', () => { page = 'circuit'; void launch(true) }),
      ])
    }))
    const report = view.report
    if (report) {
      content.append(report.overview)
      const inspect = (focus = 0) => {
        page = 'draw'
        const entry = report.read()
        label(kicker, entry.kicker)
        const controls = entry.actions.map((action, i) => button(action.label, () => {
          action.select()
          inspect(action.retain ? i + 1 : 0)
        }))
        screen(entry.title, entry.content, [button('Back', back, 'tt-primary'), ...controls], focus)
      }
      buttons.push(button('Draw & results', () => inspect(), 'tt-draw-open'))
    }
    if (failure) content.append(element('p', '', failure))
    buttons.push(button('Back', back))
    screen(view.issue ? 'Circuit unavailable' : view.event, content, buttons)
  }

  function home(focus = 0) {
    rows.forEach((row, i) => label(row.identity, names[i]))
    page = 'match'
    if (result !== undefined) {
      label(kicker, eventTitle?.() || 'Match complete  /  Singles')
      const buttons: HTMLButtonElement[] = []
      addReview(buttons, true)
      addCareer(buttons)
      addCircuit(buttons)
      if (actions.restart && !season?.participating && !career?.active) buttons.push(homeButton('restart', 'Play again', () => {
        actions.restart?.()
        close()
      }, !stats.hasPoints))
      buttons.push(homeButton('court', 'View court', close))
      screen(names[result] + ' wins', summary, buttons, focus)
      return
    }
    label(kicker, eventTitle?.() || 'Exhibition  /  Singles')
    const buttons = [
      homeButton('play', paused ? 'Resume' : 'Return to court', close, true),
      homeButton('guide', 'How to play', () => guide(0)),
      homeButton('display', 'Display settings', settings),
    ]
    if (actions.restart) buttons.push(homeButton('restart', 'Restart match', confirm))
    addReview(buttons)
    addCareer(buttons)
    addCircuit(buttons)
    screen(paused ? 'Match paused' : 'Match in progress', summary, buttons, focus)
  }

  function guide(index: number, touch = matchMedia('(any-pointer: coarse)').matches) {
    page = 'guide'
    const sections = [
      ['First serve', tap
        ? 'Tap mode. Aim first, then press Serve within one second. No need to hold both.'
        : 'The bright ball marks the server. Hold to build power, then release to serve.',
        ['Serve', 'Space', 'RB'], ['Aim', 'Arrows', 'Right stick']],
      ['Play a return', tap
        ? 'Move into position. Aim, then press Drive or Loop after the first bounce.'
        : 'Move into position and release your shot after the first bounce.',
        ['Move', 'WASD', 'Left stick'], ['Drive', 'J', 'A'], ['Loop', 'K', 'X']],
      ['Vary the spin', 'Push low with backspin or block a fast shot. Smash a high ball.',
        ['Push', 'L', 'B'], ['Block', 'U', 'LB'], ['Smash', 'I', 'Y']],
      ['Read the score', 'Games appear first, then points. At deuce, service changes every point. Win by two.',
        ['Menu', 'Esc', 'Start'], ['Select', 'Enter', 'A'], ['Back', 'Esc', 'B']],
    ] as const
    type Gesture = readonly [tip: string, ...bindings: (readonly [term: string, action: string])[]]
    const gestures: readonly Gesture[] = [
      tap
        ? ['Tap Place to set a target, then tap Serve. Tap the center of Place to aim straight.',
            ['Aim', 'Tap Place'], ['Serve', 'Tap Serve']]
        : ['Hold Serve to build power. Drag to aim and lift your finger to serve.',
            ['Power', 'Hold Serve'], ['Aim', 'Drag before lifting']],
      tap
        ? ['Slide on Move to get into position. Set your target with Place, then tap a shot after the bounce.',
            ['Move', 'Slide on Move'], ['Drive or loop', 'Tap once']]
        : ['Move with one thumb. Hold a shot with the other, then lift after the bounce.',
            ['Move', 'Slide on Move'], ['Drive or loop', 'Hold and lift']],
      ['Select spin before your shot. Choose Base to return to the standard spin for that shot.',
        ['Backspin', 'Tap Back'], ['Topspin', 'Tap Top']],
      ['Read games first, then points. The bright ball marks the server. At deuce, win by two.',
        ['Match menu', 'Top right button'], ['Select', 'Tap an option']],
    ] as const
    const [name, tip, ...controls] = sections[index]
    label(kicker, 'How to play  /  ' + (index + 1) + ' of ' + sections.length)
    const content = element('div', 'tt-guide')
    if (touch) {
      const [instruction, ...bindings] = gestures[index]
      content.append(element('p', '', instruction))
      for (const [term, action] of bindings) {
        const row = element('div', 'tt-bind tt-gesture')
        row.append(element('span', '', term), element('kbd', '', action))
        content.append(row)
      }
    } else {
      content.append(element('p', '', tip))
      for (const [term, keyboard, pad] of controls) {
        const row = element('div', 'tt-bind')
        row.append(element('span', '', term), element('kbd', '', keyboard), element('kbd', '', pad))
        content.append(row)
      }
    }
    const last = index === sections.length - 1
    screen(name, content, [
      button(last ? 'Done' : 'Next', () => last ? back() : guide(index + 1, touch), 'tt-primary'),
      button(index ? 'Previous' : 'Back', () => index ? guide(index - 1, touch) : back()),
      button(touch ? 'Keys and gamepad' : 'Touch controls', () => guide(index, !touch)),
    ])
  }

  function settings() {
    page = 'settings'
    label(kicker, 'Preferences')
    const controls = ([
      ['large', 'Large score'],
      ['contrast', 'High contrast'],
      ['announcements', 'Point banners'],
    ] as const).map(([key, name]) => {
      const control = button('', () => {
        prefs.toggle(key)
        sync()
      }, 'tt-switch')
      const value = element('span')
      value.setAttribute('aria-hidden', 'true')
      function sync() {
        control.setAttribute('aria-checked', String(prefs.values[key]))
        label(value, prefs.values[key] ? 'On' : 'Off')
      }
      control.setAttribute('role', 'switch')
      control.append(element('span', '', name), value)
      sync()
      return control
    })
    const help = element('p', '', 'Point banners briefly name the player who won the rally. The score stays visible during play.')
    screen('Display settings', help, [...controls, button('Done', back, 'tt-primary')])
  }

  function confirm() {
    page = 'restart'
    label(kicker, 'Match options')
    screen('Restart match?', element('p', '', 'The score and all games in this match will be cleared.'), [
      button('Keep playing', back, 'tt-primary'),
      button('Restart match', () => {
        actions.restart?.()
        close()
      }),
    ])
  }

  function stopReplay() {
    actions.review?.stop()
    if (!paused) actions.setPaused?.(false)
  }

  function close() {
    if (!dialog.open) return
    if (page === 'circuit') { request++; season?.cancel() }
    if (page === 'replay') stopReplay()
    dialog.close()
    if (paused) actions.setPaused?.(false)
    paused = false
    if (previous?.isConnected && previous !== mount) previous.focus({ preventScroll: true })
    else mount.blur()
  }

  function back() {
    if (page === 'match') close()
    else if (page === 'circuit') { request++; season?.cancel(); home(circuitIndex) }
    else if (page === 'draw') {
      tournament()
      list.querySelector<HTMLButtonElement>('.tt-draw-open')?.focus()
    }
    else if (page === 'replace') tournament()
    else if (page === 'registration') {
      tournament()
      list.querySelector<HTMLButtonElement>('.tt-edit')?.focus()
    }
    else if (page === 'career') home(careerIndex)
    else if (page === 'leave') home(circuitIndex)
    else if (page === 'replay') { stopReplay(); home(replayIndex) }
    else if (page === 'stats') home(statsIndex)
    else home(page === 'guide' ? 1 : page === 'settings' ? 2 : 3)
  }

  function toggle() {
    if (!dialog.open && hud.ownerDocument.querySelector('dialog[open]')) return
    if (dialog.open) return close()
    previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    paused = result === undefined && !!actions.setPaused
    if (paused) actions.setPaused?.(true)
    home()
  }

  function move(direction: Direction | 'first' | 'last', linear = false) {
    const items = Array.from(dialog.querySelectorAll<HTMLElement>('.tt-registration input, .tt-review input, .tt-actions button'))
    const i = items.findIndex(item => item === document.activeElement)
    if (i < 0 || direction === 'first' || direction === 'last') {
      lastColumn = 0
      if (direction === 'first') dialog.scrollTop = 0
      items[direction === 'last' ? items.length - 1 : 0]?.focus()
      return
    }
    // Read the actual layout on a navigation edge, including after rotation.
    const singleRow = page === 'draw' && items.length > 1 && items[0].offsetTop === items.at(-1)!.offsetTop
    if (singleRow && direction === 'left') direction = 'previous'
    if (singleRow && direction === 'right') direction = 'next'
    const paired = !linear && ((page === 'match' && items.length >= 5) ||
      (page === 'draw' && !singleRow && items.length > 2)) && items[0].offsetTop === items[1].offsetTop
    if (!paired) lastColumn = 0
    else if (items.length % 2 === 0 || i !== items.length - 1) lastColumn = i % 2
    items[neighbor(i, items.length, direction, paired, lastColumn)].focus()
  }

  const pads = menuPads()
  function poll(transition: boolean) {
    let devices: (Gamepad | null)[] | undefined
    try {
      if (!document.hidden && document.hasFocus()) devices = navigator.getGamepads?.()
    } catch { /* Gamepad access can be unavailable in embedded players. */ }
    const connected = pads.connected
    const key = pads.poll(devices)
    if (connected && !pads.connected) dialog.classList.remove('tt-pad')
    // A stroke must not select a result or change the next menu's input hints.
    if (!key || transition || (!dialog.open && key !== 'toggle')) return
    dialog.classList.add('tt-pad')
    if (page === 'replay' && dialog.open) {
      if (key === 'toggle') return back()
      if (key === 'left' || key === 'right') return actions.review?.step(key === 'left' ? -1 : 1)
    }
    if (key === 'toggle') return toggle()
    if (key === 'back') back()
    if (key === 'select' && document.activeElement instanceof HTMLButtonElement &&
        list.contains(document.activeElement)) document.activeElement.click()
    if (key !== 'select' && key !== 'back') move(key)
  }

  function key(event: KeyboardEvent) {
    if (event.defaultPrevented || event.metaKey || event.altKey || event.ctrlKey || event.isComposing) return
    if (!dialog.open && event.key !== 'Escape') return
    dialog.classList.remove('tt-pad')
    if (event.key === 'Escape') {
      if (!dialog.open && hud.ownerDocument.querySelector('dialog[open]')) return
      event.preventDefault()
      if (!event.repeat) dialog.open ? back() : toggle()
      return
    }
    if (page === 'replay' && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
      event.preventDefault()
      actions.review?.step(event.key === 'ArrowLeft' ? -1 : 1)
      return
    }
    if (event.key === 'Enter' && event.repeat) event.preventDefault()
    if (event.target instanceof HTMLInputElement &&
        ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    let direction: Direction | 'first' | 'last' | undefined
    if (event.key === 'Home') direction = 'first'
    if (event.key === 'End') direction = 'last'
    if (event.key === 'ArrowUp') direction = 'previous'
    if (event.key === 'ArrowDown') direction = 'next'
    if (event.key === 'ArrowLeft') direction = 'left'
    if (event.key === 'ArrowRight') direction = 'right'
    if (event.key === 'Tab') direction = event.shiftKey ? 'previous' : 'next'
    if (direction) {
      event.preventDefault()
      move(direction, event.key === 'Tab')
    }
  }

  dialog.oncancel = event => {
    event.preventDefault()
    back()
  }
  function pointer() {
    lastColumn = 0
    dialog.classList.remove('tt-pad')
  }
  mount.onpointerdown = dialog.onpointerdown = pointer
  // A suspended tab can receive no frames between losing and regaining focus.
  function blur() {
    pads.reset()
    dialog.classList.remove('tt-pad')
  }
  window.addEventListener('blur', blur)
  window.addEventListener('keydown', key)
  return {
    get controller() { return pads.connected },
    update(score: Score, firstServe = false, touch = false) {
      for (let i = 0; i < 2; ++i) {
        label(rows[i].games, String(score.games[i]))
        label(rows[i].points, String(score.points[i]))
      }
      const transition = result !== score.winner
      if (transition) {
        result = score.winner
        if (dialog.open) close()
        const final = result !== undefined
        mount.dataset.icon = final || !actions.setPaused ? 'menu' : 'pause'
        const text = final ? 'Match result' : actions.setPaused ? 'Pause match' : 'Match menu'
        mount.setAttribute('aria-label', text)
        mount.title = text + ' (Esc)'
        if (final) toggle()
      }
      poll(transition)
      const discover = firstServe && !!actions.setPaused && !!(season || career?.available)
      if (launcher.hidden === discover) launcher.hidden = !discover
      if (discover) label(launcher, touch ? 'Menu' : pads.connected ? 'Menu · Start' : 'Menu · Esc')
    },
    dispose() {
      bounds?.disconnect()
      window.removeEventListener('blur', blur)
      window.removeEventListener('keydown', key)
      close()
    },
  }
}
