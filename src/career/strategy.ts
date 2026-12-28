import { node, button } from './elements'
import type { Career, Practice, Skill } from './progression'
import { matchAttributes, rankingPoints, trainingCost } from './progression'
import { rankingForecast, trainingPlans } from './planner'

export function rankPreview(state: Career) {
  const host = node('div', '', 'rank-preview')
  const rows = rankingForecast(state)
  const expiring = rows[0]!.expiring
  const toggle = button('Rank forecast', () => {
    preview.hidden = !preview.hidden
    toggle.setAttribute('aria-expanded', String(!preview.hidden))
  })
  toggle.setAttribute('aria-expanded', 'false')
  const preview = node('div')
  preview.hidden = true
  const table = node('table')
  // A gamepad can scroll the forecast into view before moving to the event list.
  table.tabIndex = 0
  table.setAttribute('aria-label', 'Projected standings by event finish')
  const heading = table.createTHead().insertRow()
  const headings = expiring ? ['Finish', 'Award', 'Net', 'Total', 'Rank'] : ['Finish', 'Award', 'Total', 'Rank']
  for (const text of headings) {
    const th = node('th', text)
    th.scope = 'col'
    heading.append(th)
  }
  const body = table.createTBody()
  for (const f of rows) {
    const tr = body.insertRow()
    const title = node('th', f.finish)
    title.scope = 'row'
    tr.append(title, node('td', '+' + f.award))
    if (expiring) tr.append(node('td', (f.net > 0 ? '+' : '') + f.net, f.net < 0 ? 'drop' : ''))
    tr.append(node('td', String(f.total)), node('td', String(f.rank), f.movement < 0 ? 'drop' : ''))
  }
  const previous = state.seasons.at(-1)?.finishes[state.week - 1]
  const detail = expiring
    ? expiring + ' points expire after this event.'
    : 'Your eight latest events count toward your rank.'
  preview.append(node('p', rankingPoints(state) + ' points now. ' + detail, 'hint'))
  if (previous) {
    const finish = previous.won ? 'Champion' : previous.round
    const defend = rows.find(row => row.movement >= 0)
    const goal = !defend ? 'Rank will drop' : defend === rows[0]
      ? 'Rank secured' : defend.finish === 'Champion' ? 'Win to hold rank' : 'Reach the ' + defend.finish.toLowerCase() + ' to hold rank'
    preview.append(node('p', 'Last season · ' + finish + ' · ' + previous.opponent, 'hint'),
      node('strong', goal, 'goal'))
  }
  preview.append(table)
  host.append(toggle, preview)
  return host
}

export function sessionEditor(state: Career, finish: (sessions?: readonly Practice[]) => void) {
  const editor = node('div', '', 'session-editor')
  const plans = trainingPlans(state)
  let selected = plans.find(p => p.sessions.every(practice => practice === 'rest'))!
  let replaced: Practice | undefined
  const steps = Array.from({ length: state.sessions }, (_, i) => {
    const step = node('div', '', 'step')
    const value = node('strong')
    const move = (delta: number) => {
      const options = choices(i)
      const current = options.indexOf(selected.sessions[i]!)
      const practice = options[(current + delta + options.length) % options.length]
      const remaining = prefix(i).filter(p => p.sessions[i] === practice)
      // Keep the later choice if legal, otherwise select recovery.
      const previous = selected.sessions[i + 1]
      selected = remaining.find(p => p.sessions[i + 1] === previous) ??
        remaining.find(p => p.sessions[i + 1] === 'rest')!
      replaced = selected.sessions[i + 1] === previous ? undefined : previous
      refresh()
    }
    const n = 3 - state.sessions + i
    const before = button('‹', () => move(-1))
    const after = button('›', () => move(1))
    before.setAttribute('aria-label', 'Previous drill for session ' + n)
    after.setAttribute('aria-label', 'Next drill for session ' + n)
    const title = node('div')
    title.append(node('small', 'Session ' + n), value)
    step.append(before, title, after)
    return { step, value, before, after }
  })
  function prefix(index: number) {
    return plans.filter(plan => selected.sessions.slice(0, index).every((p, i) => plan.sessions[i] === p))
  }
  function choices(index: number) {
    return [...new Set(prefix(index).map(p => p.sessions[index]!))]
  }
  function reversed() {
    const [first, second] = selected.sessions
    if (!second || first === second) return
    return plans.find(plan => plan.sessions[0] === second && plan.sessions[1] === first)
  }
  const swap = button('', () => {
    replaced = undefined
    selected = reversed() ?? selected
    refresh()
  }, 'swap')
  const report = node('div')
  report.setAttribute('aria-live', 'polite')
  const prior = matchAttributes(state)
  function refresh() {
    steps.forEach(({ value, before, after }, i) => {
      value.textContent = selected.sessions[i]!
      before.disabled = after.disabled = choices(i).length === 1
    })
    const reverse = reversed()
    swap.hidden = !reverse
    if (reverse) swap.textContent = 'Swap order  ·  ' + reverse.energy + ' energy'
    const table = node('table')
    table.setAttribute('aria-label', 'Training projection')
    const row = table.createTHead().insertRow()
    for (const label of ['Skill', 'Now', 'Trained', 'Match']) row.append(node('th', label))
    const body = table.createTBody()
    for (const skill of Object.keys(prior) as Skill[]) {
      const delta = selected.effective[skill] - prior[skill]
      const cell = node('td', String(selected.effective[skill]), delta < 0 ? 'drop' : delta > 0 ? 'gain' : 'same')
      if (delta) cell.append(node('span', (delta > 0 ? ' +' : ' ') + delta))
      body.insertRow().append(node('th', skill), node('td', String(prior[skill])),
        node('td', String(selected.permanent[skill])), cell)
    }
    report.replaceChildren(node('p', 'Energy  ' + selected.energyPath.join(' → '), 'caption'), table)
    if (replaced) {
      const available = selected.energyPath[1]!
      const cost = trainingCost[replaced]
      const reason = cost > available ? replaced + ' needs ' + cost + ' energy and only ' + available + ' remains.'
        : replaced + ' is already in peak form.'
      report.append(node('p', 'Session 2 switched to rest because ' + reason, 'hint warning'))
    } else {
      const forced = steps.filter(step => step.before.disabled)
      if (forced.length) {
        const n = steps.indexOf(forced[0]!) + 3 - state.sessions
        report.append(node('p', 'Only rest is available in session ' + n + '.', 'hint'))
      }
    }
    if (selected.fatigue) report.append(node('p', 'Fatigue costs ' + selected.fatigue +
      (selected.fatigue === 1 ? ' point' : ' points') + ' on every skill.', 'hint warning'))
    const form = Object.entries(selected.form).filter(([, penalty]) => penalty > 0)
    if (form.length) {
      const loss = form.map(([skill, penalty]) => skill + ' −' + penalty).join(', ')
      report.append(node('p', 'Out of practice · ' + loss + '. Train these skills to recover form.', 'hint'))
    }
  }
  const actions = node('div', '', 'actions')
  actions.append(button('Cancel', () => finish()), button('Use plan', () => finish(selected.sessions), 'primary'))
  editor.append(node('p', 'Training preview', 'caption'), ...steps.map(s => s.step), swap, report, actions)
  refresh()
  return editor
}
