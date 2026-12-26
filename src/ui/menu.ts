import { element, label } from './board'
import type { Pair, Score } from './score'

/** Only the host can suspend stepping or reset the engine. */
export interface MatchActions {
  setPaused?(paused: boolean): void
  restart?(): void
}

function button(text: string, action: () => void, className = '') {
  const node = element('button', className, text)
  node.type = 'button'
  node.onclick = action
  return node
}

export function createMenu(hud: HTMLElement, names: Pair<string>, actions: MatchActions) {
  const dialog = element('dialog', 'tt-menu')
  const mount = button('', toggle, 'tt-open')
  mount.setAttribute('aria-haspopup', 'dialog')
  mount.setAttribute('aria-label', actions.setPaused ? 'Pause match' : 'Match menu')
  mount.dataset.icon = actions.setPaused ? 'pause' : 'menu'
  mount.title = mount.getAttribute('aria-label') + ' (Esc)'
  const kicker = element('div', 'tt-kicker')
  const title = element('h2')
  const body = element('div', 'tt-body')
  const list = element('div', 'tt-actions')
  const summary = element('div', 'tt-summary')
  const rows = names.map(name => {
    const player = element('bdi', 'tt-name', name)
    const row = element('div', 'tt-summary-row')
    const games = element('span')
    const points = element('strong')
    row.append(player, games, points)
    return { row, games, points }
  })
  const header = element('div', 'tt-summary-row')
  header.append(element('span', '', 'Player'), element('span', '', 'Games'), element('span', '', 'Points'))
  summary.append(header, ...rows.map(r => r.row))
  dialog.append(kicker, title, body, list)
  hud.append(mount, dialog)

  let paused = false
  let previous: HTMLElement | null = null
  let page: 'match' | 'restart' | 'guide' = 'match'

  function screen(name: string, content: HTMLElement, buttons: HTMLButtonElement[], focus = 0) {
    label(title, name)
    dialog.dataset.page = page
    dialog.setAttribute('aria-label', name)
    body.replaceChildren(content)
    list.replaceChildren(...buttons)
    if (!dialog.open) dialog.showModal()
    dialog.scrollTop = 0
    buttons[focus].focus()
  }

  function home(focus = 0) {
    page = 'match'
    label(kicker, 'Ruye Miz Tenis  /  Singles')
    const buttons = [
      button(paused ? 'Resume' : 'Return to court', close, 'tt-primary'),
      button('How to play', guide),
    ]
    if (actions.restart) buttons.push(button('Restart match', confirm))
    screen(paused ? 'Match paused' : 'Match in progress', summary, buttons, focus)
  }

  function guide() {
    page = 'guide'
    label(kicker, 'Court guide  /  Singles')
    const content = element('div', 'tt-guide')
    for (const [term, tip] of [
      ['Scoreboard', 'The bright ball marks the server. Read games first, then points.'],
      ['Serve', 'Bounce once on your side, then once on the other side.'],
      ['Return', 'After the first bounce, play the ball back before it bounces again.'],
      ['Deuce', 'At ten all, service switches every point. Win by two.'],
    ]) content.append(element('strong', '', term), element('p', '', tip))
    screen('How to play', content, [button('Back', back, 'tt-primary')])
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

  function close() {
    if (!dialog.open) return
    dialog.close()
    if (paused) actions.setPaused?.(false)
    paused = false
    if (previous?.isConnected && previous !== mount) previous.focus({ preventScroll: true })
    else mount.blur()
  }

  function back() {
    if (page === 'match') close()
    else home(page === 'guide' ? 1 : 2)
  }

  function toggle() {
    if (dialog.open) return close()
    previous = document.activeElement instanceof HTMLElement ? document.activeElement : null
    paused = !!actions.setPaused
    if (paused) actions.setPaused?.(true)
    home()
  }

  function key(event: KeyboardEvent) {
    if (event.defaultPrevented || event.metaKey || event.altKey || event.ctrlKey || event.isComposing) return
    if (event.key === 'Escape') {
      event.preventDefault()
      if (!event.repeat) dialog.open ? back() : toggle()
      return
    }
    if (!dialog.open) return
    const items = Array.from(list.querySelectorAll('button'))
    const i = items.findIndex(item => item === document.activeElement)
    let step = 0
    if (event.key === 'ArrowUp' || (event.key === 'Tab' && event.shiftKey)) step = -1
    if (event.key === 'ArrowDown' || (event.key === 'Tab' && !event.shiftKey)) step = 1
    if (step) {
      event.preventDefault()
      items[(i + step + items.length) % items.length].focus()
    }
  }

  dialog.oncancel = event => {
    event.preventDefault()
    back()
  }
  window.addEventListener('keydown', key)
  return {
    update(score: Score) {
      for (let i = 0; i < 2; ++i) {
        label(rows[i].games, String(score.games[i]))
        label(rows[i].points, String(score.points[i]))
      }
    },
    dispose() {
      window.removeEventListener('keydown', key)
      close()
    },
  }
}
