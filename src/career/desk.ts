import type { CareerModule } from './index'
import { calendar, createCareer, nextMatch, prepare, trainingCost } from './progression'
import type { Hand, Practice, Style } from './progression'
import styles from './desk.css?inline'

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string) {
  const el = document.createElement(tag)
  if (text) el.textContent = text
  if (className) el.className = className
  return el
}
function button(label: string, action: () => void, className = '') {
  const control = node('button', label, className)
  control.type = 'button'
  control.onclick = action
  return control
}

export function mountCareerDesk(root: HTMLElement, career: CareerModule) {
  const desk = node('dialog', '', 'tt-career')
  desk.setAttribute('aria-label', 'Career')
  const section = node('section')
  const alert = node('p', '', 'warning')
  alert.setAttribute('role', 'alert')
  const exit = node('a', 'Exhibition')
  const url = new URL(location.href)
  url.searchParams.delete('career')
  exit.href = url.href
  function heading(kicker: string, title: string) {
    const strip = node('header')
    strip.append(node('span', kicker), exit)
    section.replaceChildren(strip, node('h1', title))
  }
  function profile() {
    heading('CAREER   /   01', 'Your player')
    const form = node('form')
    let hand: Hand = 'right'
    let style: Style = 'balanced'
    const label = node('label', 'Player name')
    const name = node('input')
    name.required = true
    name.autocomplete = 'off'
    name.maxLength = 28
    label.append(name)
    const skills = node('div', '', 'skills')
    const refresh = () => {
      const c = createCareer({ name: 'New player', style, hand })
      skills.replaceChildren(...Object.entries(c.attributes).map(([skill, value]) => {
        const item = node('div', skill)
        item.append(node('strong', String(value)))
        return item
      }))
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
      skills, start, alert)
    form.onsubmit = e => {
      e.preventDefault()
      try { career.start({ name: name.value, style, hand }); render() }
      catch (error) { alert.textContent = (error as Error).message }
    }
    section.append(form)
  }
  function render() {
    const state = career.state
    if (!state) return profile()
    const event = calendar[state.week - 1]!
    heading('SEASON ' + state.season + '   /   WEEK ' + state.week, event.name)
    section.append(node('p', event.city + '   ·   ' + event.points + ' points'), node('h2', state.player.name + '   /   No. ' + state.rank))
    const match = nextMatch(state)
    if (match) {
      section.append(node('p', match.round + '   ·   Best of five'), node('h2', 'vs ' + match.opponent))
      const launch = button('Play match', () => {
        career.beginMatch()
        desk.close()
      }, 'primary')
      section.append(launch)
      return
    }
    section.append(node('p', 'Energy ' + state.energy + ' / 100   ·   ' + state.sessions + ' sessions left'))
    for (const practice of Object.keys(trainingCost) as Practice[]) {
      const title = practice[0]!.toUpperCase() + practice.slice(1)
      const drill = button(title, () => { career.train(practice); render() }, 'drill')
      try {
        const result = prepare(state, practice)
        if (practice !== 'rest') drill.append(node('span', state.attributes[practice] + ' → ' + result.attributes[practice]))
        drill.append(node('span', result.energy + ' energy'))
      } catch { drill.disabled = true }
      section.append(drill)
    }
  }
  desk.append(node('style', styles), section)
  root.append(desk)
  render()
  desk.oncancel = e => e.preventDefault()
  desk.addEventListener('keydown', e => e.stopPropagation())
  desk.showModal()
  return () => desk.remove()
}
