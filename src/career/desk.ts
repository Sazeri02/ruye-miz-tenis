import type { CareerModule } from './index'
import { calendar, createCareer, matchAttributes, nextMatch, prepare, trainingCost } from './progression'
import type { Attributes, Hand, Practice, Style } from './progression'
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

function ratings(attributes: Attributes, permanent = attributes) {
  const skills = node('div', '', 'skills')
  for (const skill of Object.keys(attributes) as (keyof Attributes)[]) {
    const item = node('div', skill)
    const value = node('strong', String(attributes[skill]))
    const delta = attributes[skill] - permanent[skill]
    if (delta) value.append(node('small', ' ' + delta))
    item.append(value)
    skills.append(item)
  }
  return skills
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
    heading('CAREER   /   PLAYER SETUP', 'Your player')
    const form = node('form')
    let hand: Hand = 'right'
    let style: Style = 'balanced'
    const label = node('label', 'Player name')
    const name = node('input')
    name.autofocus = true
    name.required = true
    name.autocomplete = 'off'
    name.maxLength = 28
    label.append(name)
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
    const line = node('div', '', 'meta')
    line.append(node('span', event.city + '   ·   ' + event.points + ' points'), node('span', 'Rank ' + state.rank))
    const energy = node('progress')
    energy.max = 100
    energy.value = state.energy
    energy.setAttribute('aria-label', 'Energy')
    section.append(line)
    const match = nextMatch(state)
    if (match) {
      const rivals = node('div', '', 'rivals')
      rivals.append(node('h2', state.player.name), node('span', 'VS'), node('h2', match.opponent))
      section.append(node('p', match.round + '   ·   Best of five', 'caption'), rivals,
        node('p', 'Energy ' + state.energy + ' / 100'), energy,
        node('p', 'Match ratings', 'caption'), ratings(match.attributes, state.attributes))
      const launch = button('Play match', () => {
        career.beginMatch()
        desk.close()
      }, 'primary')
      section.append(launch)
      return
    }
    const info = node('div', '', 'meta')
    info.append(node('span', 'Energy ' + state.energy + ' / 100'), node('span', state.sessions === 1 ? '1 session left' : '2 sessions left'))
    section.append(node('h2', state.player.name), info, energy)
    const columns = node('div', '', 'columns')
    columns.append(node('span', 'Practice'), node('span', 'Rating'), node('span', 'Energy'))
    section.append(columns)
    for (const practice of Object.keys(trainingCost) as Practice[]) {
      const title = practice[0]!.toUpperCase() + practice.slice(1)
      const drill = button('', () => { career.train(practice); render() }, 'drill')
      drill.append(node('b', title))
      try {
        const result = prepare(state, practice)
        const rating = practice === 'rest' ? 'Recovery' :
          matchAttributes(state)[practice] + ' → ' + matchAttributes(result)[practice]
        drill.append(node('span', rating))
        drill.append(node('span', String(result.energy), result.energy < 75 ? 'low' : ''))
      } catch { drill.disabled = true }
      section.append(drill)
    }
    section.append(node('p', 'Below 75 energy, fatigue reduces match ratings.', 'hint'))
  }
  desk.append(node('style', styles), section)
  root.append(desk)
  render()
  desk.oncancel = e => e.preventDefault()
  desk.addEventListener('keydown', e => e.stopPropagation())
  desk.showModal()
  return () => desk.remove()
}
