import type { PreparedAppearance } from './appearance'
import { drawPreview } from './drawPreview'
import { node } from './elements'
import type { Fixture } from './fixture'
import { rankingForecast } from './planner'
import type { Career } from './progression'

function contestant(label: string, name: string, seed?: number) {
  const row = node('div')
  const title = node('h2', name)
  title.dir = 'auto'
  row.append(node('span', label), title)
  if (seed != null) row.append(node('small', 'Seed ' + seed))
  return row
}

// A win only pays out at the final. Until then the opponent and the
// player's eventual award are both undecided, even in a seeded draw.
function stakes([loss, win]: ReturnType<typeof rankingForecast>) {
  const finish = (row: typeof loss) => row.award + ' pts · Rank ' + row.rank
  const outcomes = node('dl', '', 'stakes')
  const outcome = (label: string, value: string) => {
    const column = node('div')
    column.append(node('dt', label), node('dd', value))
    return column
  }
  outcomes.append(outcome('With a win', win.finish === 'Champion' ? finish(win) : win.finish),
    outcome('With a loss', finish(loss)))
  return outcomes
}

export function matchPanel(state: Career, match: Fixture, appearance?: PreparedAppearance) {
  const preview = appearance && drawPreview(appearance)
  const panel = node('div', '', 'match-panel')
  const heading = node('p', '', 'caption')
  heading.append(node('span', match.round + ' · Best of five'))
  if (preview?.table != null) heading.append(node('span', 'Table ' + preview.table))
  const rivals = node('div', '', 'rivals')
  rivals.append(contestant('You', match.player.name, preview?.seed),
    contestant('Vs', match.opponent, preview?.rivalSeed))
  const forecast = rankingForecast(state)
  panel.append(heading, rivals, stakes(forecast))
  const expiring = forecast[0]!.expiring
  if (expiring) panel.append(node('small', expiring + ' pts expire after this event.', 'expiry'))
  return panel
}
