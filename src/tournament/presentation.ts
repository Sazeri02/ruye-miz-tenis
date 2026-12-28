import type { Tour } from './tour'
import type { Tournament } from './tournament'
import { eventSheet, type FixtureRow } from './report'
import css from './presentation.css?inline'

function node<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = '') {
  const el = document.createElement(tag)
  el.className = className
  el.textContent = text
  return el
}

function section(title: string, className: string) {
  const el = node('section', className)
  el.setAttribute('aria-label', title)
  el.append(node('style', '', css))
  return el
}

function bracket(rounds: FixtureRow[][], tour: Tour) {
  const draw = tour.current
  const tree = node('div', 'tt-tree')
  const heading = node('div', 'tt-tree-heading')
  heading.append(node('strong', '', 'Singles draw'),
    node('span', '', draw.results.length + ' / ' + (draw.seeds.length - 1) + ' matches complete'))
  tree.append(heading)
  for (const round of rounds) {
    const column = node('section', 'tt-tree-round')
    column.append(node('h3', '', round[0].match.round))
    for (const { match, names, wins, code } of round) {
      const slot = node('div', 'tt-tree-slot')
      const card = node('div', 'tt-tree-card')
      card.setAttribute('role', 'group')
      card.setAttribute('aria-label', code + ' · ' + match.status)
      const header = node('div', 'tt-tree-label')
      header.append(node('span', '', code), node('span', '', match.table ? 'Table ' + match.table : 'Bye'))
      card.append(header)
      match.players.forEach((player, side) => {
        const line = node('div', 'tt-tree-line')
        if (player?.id === tour.playerId) line.classList.add('tt-local')
        if (!player) line.classList.add('tt-unconfirmed')
        if (wins && player === match.winner) {
          line.classList.add('tt-advanced')
          line.append(node('span', 'tt-sr', 'Winner '))
        }
        const seed = node('span', 'tt-seed', player ? String(player.seed) : '–')
        if (player) seed.setAttribute('aria-label', 'Seed ' + player.seed)
        line.append(seed, node('bdi', '', names[side]))
        if (wins) line.append(node('strong', '', String(wins[side])))
        card.append(line)
      })
      slot.append(card)
      column.append(slot)
    }
    tree.append(column)
  }
  return tree
}

function scorecard({ match, names, wins, code }: FixtureRow, playerId: string, fresh: boolean, columns: number) {
  const table = node('table', 'tt-scorecard')
  const caption = table.createCaption()
  const info = match.table ? code + ' · Table ' + match.table : code
  const status = { pending: 'Pending', scheduled: 'Scheduled', ready: 'Ready', bye: 'Bye', complete: 'Complete' }
  caption.append(node('span', '', info), node('span', '', status[match.status]))
  if (!fresh && match.start !== null) {
    const time = node('time')
    const start = new Date(match.start)
    time.dateTime = start.toISOString()
    time.textContent = start.toLocaleString('en-GB', {
      day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC',
    }) + ' UTC'
    time.title = 'Scheduled start · ' + time.dateTime
    caption.append(time)
  }
  const games = Array.from({ length: columns }, (_, i) => 'G' + (i + 1))
  headings(table, ['Seed / Player', ...games, 'Games'])
  const body = table.createTBody()
  match.players.forEach((player, side) => {
    const row = body.insertRow()
    const identity = node('th')
    identity.scope = 'row'
    if (player?.id === playerId) row.classList.add('tt-local')
    if (!player) row.classList.add('tt-unconfirmed')
    if (player) identity.append(node('span', 'tt-seed', String(player.seed)))
    identity.append(node('bdi', '', names[side]))
    if (wins && player === match.winner) {
      row.classList.add('tt-advanced')
      identity.append(node('span', 'tt-sr', ' · Winner'))
    }
    row.append(identity)
    for (let i = 0; i < columns; i++) {
      const score = row.insertCell()
      const game = match.games[i]
      if (!game) {
        score.setAttribute('aria-label', 'Not played')
        continue
      }
      score.textContent = String(game[side])
      if (game[side] > game[1 - side]) score.className = 'tt-game-won'
    }
    row.insertCell().textContent = wins ? String(wins[side]) : '–'
  })
  return table
}

function headings(table: HTMLTableElement, titles: string[]) {
  const head = table.createTHead().insertRow()
  for (const text of titles) {
    const col = node('th', '', text)
    col.scope = 'col'
    head.append(col)
  }
}

function standings(draw: Tournament, playerId: string, start: number) {
  const table = node('table', 'tt-ranks')
  headings(table, ['Rank', 'Player', 'Place', 'Award', 'Points'])
  const body = table.createTBody()
  for (const player of draw.rankings.slice(start, start + 8)) {
    const row = body.insertRow()
    if (player.id === playerId) row.classList.add('tt-local')
    row.insertCell().textContent = String(player.rank)
    const identity = node('th')
    identity.scope = 'row'
    identity.append(node('bdi', '', player.name))
    row.append(identity)
    row.insertCell().textContent = player.place ? String(player.place) : '–'
    row.insertCell().textContent = draw.champion ? '+' + player.award : '–'
    row.insertCell().textContent = String(player.points)
  }
  return table
}

/** Built only while the paused menu inspects an invitation or a loaded event. */
export function eventReport(tour: Tour, fresh: boolean) {
  const { current: draw, playerId } = tour
  const sheet = eventSheet(draw, playerId)
  const overview = section('Event details', 'tt-overview')
  const stats = node('div', 'tt-tour-stats')
  const local = draw.rankings.find(p => p.id === playerId)!
  if (draw.champion) {
    stats.append(node('span', '', 'Place ' + local.place + ' · +' + local.award + ' pts'),
      node('span', '', 'Rank ' + local.rank + ' · ' + local.points + ' pts'))
  } else if (sheet.last && sheet.upcoming && sheet.upcoming.match.status !== 'ready') {
    stats.append(node('span', '', 'Next · ' + sheet.upcoming.match.round), node('bdi', '', sheet.nextOpponent))
  } else {
    const field = draw.seeds.length + ' players · ' + draw.event.tables + ' tables'
    stats.append(node('span', '', local.place ? 'Place ' + local.place : field),
      node('span', '', 'Title · ' + draw.event.championPoints + ' pts'))
  }
  overview.append(stats)
  // Larger fields stay paged so a 128-player save never expands the dialog sideways.
  if (sheet.rounds.length === 3) overview.append(bracket(sheet.rounds, tour))
  return {
    overview, resultRound: sheet.last?.match.round,
    nextEvent: draw.champion ? tour.schedule[tour.events.length]?.name : undefined,
    read: reader(tour, fresh, sheet),
  }
}

function eventPages(draw: Tournament, playerId: string, fresh: boolean, sheet = eventSheet(draw, playerId)) {
  const pages = sheet.pages.map(({ rows, range }) => ({
    title: rows[0].match.round,
    subtitle: range || 'Best of ' + draw.event.bestOf,
    render() {
      const content = section('Draw and results', 'tt-draw-results')
      // Align both scorecards without creating results for games that never started.
      const columns = Math.max(...rows.map(row => row.match.games.length))
      for (const row of rows) content.append(scorecard(row, playerId, fresh, columns))
      return content
    },
  }))
  const ranks = pages.length
  for (let start = 0; start < draw.rankings.length; start += 8) {
    const end = Math.min(start + 8, draw.rankings.length)
    pages.push({
      title: 'Circuit standings',
      subtitle: 'Ranks ' + (start + 1) + '–' + end,
      render() {
        const content = section('Circuit standings', 'tt-draw-results')
        content.append(standings(draw, playerId, start), node('p', '', draw.champion
          ? 'Event awards included in total points.' : 'Points are awarded after the final.'))
        return content
      },
    })
  }
  return { pages, ranks, selected: sheet.selected }
}

// Browsing an earlier stop must never switch the playable event or touch its save.
function reader(tour: Tour, fresh: boolean, sheet: ReturnType<typeof eventSheet>) {
  const events = tour.events
  const current = events.length - 1
  let stop = current
  let book = eventPages(events[stop], tour.playerId, fresh, sheet)
  let fixture = book.selected
  let index = fixture
  return () => {
    const { pages, ranks } = book
    const entry = pages[index]
    const ranking = index >= ranks
    const first = ranking ? ranks : 0
    const end = ranking ? pages.length : ranks
    const actions: { label: string; select(): void; retain?: boolean }[] = []
    if (end - first > 1) {
      actions.push(
        { label: 'Next page', select() { index = index + 1 === end ? first : index + 1 }, retain: true },
        { label: 'Previous page', select() { index = index === first ? end - 1 : index - 1 }, retain: true },
      )
    }
    if (ranking) {
      actions.push({ label: 'Draw & results', select() { index = fixture } })
      if (current > 0) actions.push({
        label: stop ? 'Previous event' : 'Current event',
        select() {
          stop = stop ? stop - 1 : current
          book = eventPages(events[stop], tour.playerId, fresh)
          fixture = book.selected
          index = book.ranks
        },
      })
    } else {
      actions.push({ label: 'Standings', select() { fixture = index; index = ranks } })
    }
    return {
      title: entry.title, kicker: events[stop].event.name + '  /  ' + entry.subtitle,
      content: entry.render(), actions,
    }
  }
}
