import { expect, test } from 'vitest'
import { createModule, type Difficulty } from '../../src/design'
import type { Side, StudioContext, StudioEvent } from '../../src/contracts'

function match(level: Difficulty = 'advanced') {
  const api = createModule({ root: {} } as StudioContext)
  api.configure({ difficulty: level })
  let tick = 0
  function send(kind: StudioEvent['kind'], side: Side, z = 0) {
    const event = { kind, side, tick: ++tick, position: { x: 0, y: 0.78, z }, speed: 7 }
    api.event(event)
    return event
  }
  return { api, send, read: () => api.read().match! }
}

test('official point events alone count, with separate service and receipt samples', () => {
  const { send, api, read } = match()
  send('serve', 1)
  send('table', 1, -1)
  send('table', 1, 1)
  send('let', 1)
  expect(read().played).toBe(0)
  send('serve', 0)
  send('table', 0, 1)
  send('table', 0, -1)
  send('paddle', 1)
  send('table', 1, 1)
  send('paddle', 0)
  send('net', 0)
  send('table', 0, -1)
  api.event(send('point', 0))
  send('serve', 1)
  send('table', 1, -1)
  send('table', 1, 1)
  send('point', 1)
  send('game', 1)
  expect(read()).toMatchObject({
    played: 2, wins: 1, serving: { played: 1, won: 1 },
    receiving: { played: 1, won: 0 }, returns: 1, misses: 1,
  })
})

test('no advice from a short streak, balanced sample, or beyond the playable levels', () => {
  for (const [level, won, expected] of [
    ['advanced', 20, 'elite'], ['advanced', 0, 'club'], ['advanced', 14, null],
    ['elite', 20, null], ['club', 0, null],
  ] as const) {
    const { read, send, api } = match(level)
    for (let n = 0; n < 20; n++) {
      expect(read().suggestedDifficulty).toBeNull()
      send('point', n < won ? 0 : 1)
    }
    expect(read().suggestedDifficulty).toBeNull()
    send('match', won > 10 ? 0 : 1)
    expect(read().suggestedDifficulty).toBe(expected)
    expect(api.read().settings.difficulty).toBe(level)
  }
})

test('last 32 points replace old results, guidance off and practice suppress advice', () => {
  const { api, read, send } = match()
  for (let i = 0; i < 100; i++) send('point', i < 68 ? 0 : 1)
  send('match', 0)
  expect(read()).toMatchObject({
    played: 32, wins: 0, suggestedDifficulty: 'elite', fullMatch: { played: 100, wins: 68 },
  })
  api.configure({ guidance: 'off' })
  expect(api.read().match).toBeNull()
  api.configure({}, 'depth')
  expect(api.read().match).toBeNull()
})

test('an unplayable far feed is not a missed return', () => {
  const { read, send } = match()
  send('serve', 0)
  send('paddle', 1)
  send('floor', 1)
  send('point', 1)
  expect(read().misses).toBe(0)
})

test('practice advice requires six observed opportunities and addresses repeat misses', () => {
  const { read, send } = match()
  for (let n = 0; n < 6; n++) {
    send('serve', 1)
    send('table', 1, 0.9)
    send('floor', 1)
    expect(read().practice).toBeNull()
    send('point', 1)
  }
  expect(read().practice).toBe('depth')
})

test('a run of short-feed misses recommends touch instead of deep targets', () => {
  const { send, read } = match()
  for (let i = 0; i < 6; i++) {
    send('serve', 1)
    send('table', 1, -0.63)
    send('table', 1, 0.35)
    send('table', 1, 0.87)
    send('point', 1)
  }
  expect(read().practice).toBe('touch')
  expect(read().shortFeeds).toEqual({ played: 6, misses: 6 })
})

test('clean one-shot wins alone do not imply weak touch', () => {
  const { send, read } = match()
  for (let i = 0; i < 6; i++) {
    send('paddle', 1)
    send('table', 1, 1)
    send('paddle', 0)
    send('table', 0, -1)
    send('point', 0)
  }
  expect(read().practice).toBeNull()
})

test('sustained exchanges without repeated misses suggest changing direction', () => {
  const { send, read } = match()
  for (let i = 0; i < 6; i++) {
    for (let n = 0; n < 3; n++) {
      send('paddle', 1)
      send('table', 1, 0.48)
      send('paddle', 0)
      send('table', 0, -1)
    }
    send('point', 0)
  }
  expect(read().practice).toBe('switch')
  expect(read().shortFeeds).toEqual({ played: 18, misses: 0 })
})

test('a new match after a terminal event starts fresh with or without a clock reset', () => {
  for (const newTick of [1, 300]) {
    const { api, send, read } = match('elite')
    for (let i = 0; i < 7; i++) send('point', 0)
    send('match', 0)
    expect(read().complete).toBe(true)
    const position = { x: 0, y: 1, z: 1.54 }
    api.event({ kind: 'serve', tick: newTick, side: 0, speed: 2, position })
    api.event({ kind: 'point', tick: newTick + 50, side: 1, speed: 0, position })
    expect(read()).toMatchObject({ played: 1, wins: 0, complete: false })
    expect(api.read().settings.difficulty).toBe('elite')
  }
})

test('a manual restart drops old match results even before the terminal event', () => {
  const { api, send, read } = match()
  send('point', 0)
  send('point', 0)
  api.event({ tick: 1, side: 0, speed: 0, position: { x: 0, y: 0, z: 0 }, kind: 'serve' })
  expect(read().played).toBe(0)
})

test('pause retains the current review, restart clears it before the next serve', () => {
  const { api, send, read } = match()
  send('point', 0)
  const frame = (tick: number) => api.frame({ tick } as Parameters<typeof api.frame>[0])
  frame(630)
  frame(630)
  expect(read().played).toBe(1)
  frame(0)
  expect(read().played).toBe(0)
})

test('pool complete rematches, keep the single match result and reset on configure', () => {
  const { send, api, read } = match()
  for (let game = 0; game < 4; game++) {
    send('serve', 0)
    for (let i = 0; i < 50; i++) send('point', i < 31 ? 0 : 1)
    expect(read().suggestedDifficulty).toBeNull()
    send('match', 0)
    expect(read().fullMatch).toEqual({ played: 50, wins: 31 })
    const matches = Math.min(3, game + 1)
    expect(read().difficultySample).toEqual({ matches, played: 50 * matches, wins: 31 * matches })
    expect(read().suggestedDifficulty).toBe(game === 2 ? 'elite' : null)
  }
  api.configure({ difficulty: 'advanced' })
  expect(read().difficultySample).toBeNull()
  for (let i = 0; i < 50; i++) send('point', i < 31 ? 0 : 1)
  send('match', 0)
  expect(read().suggestedDifficulty).toBeNull()
})

test('a rewound rematch retains only completed samples and excludes an abandoned game', () => {
  const { send, api, read } = match()
  for (let i = 0; i < 50; i++) send('point', i < 31 ? 0 : 1)
  send('match', 0)
  api.frame({ tick: 0 } as Parameters<typeof api.frame>[0])
  for (let i = 0; i < 100; i++) send('point', 1)
  api.frame({ tick: 0 } as Parameters<typeof api.frame>[0])
  for (let i = 0; i < 50; i++) send('point', i < 31 ? 0 : 1)
  send('match', 0)
  expect(read().difficultySample).toEqual({ matches: 2, played: 100, wins: 62 })
  expect(read().suggestedDifficulty).toBeNull()
})

test('history cannot override a turnaround in the current match', () => {
  const { send, read } = match()
  function finish(wins: number, winner: Side) {
    send('serve', 0)
    for (let i = 0; i < 60; i++) send('point', i < wins ? 0 : 1)
    send('match', winner)
    return read().suggestedDifficulty
  }
  expect(finish(12, 1)).toBe('club')
  expect(finish(12, 1)).toBeNull()
  expect(finish(36, 0)).toBeNull()
  expect(finish(45, 0)).toBeNull()
  expect(finish(45, 0)).toBe('elite')
})

test('a match won despite conceding more points cannot recommend lowering difficulty', () => {
  const { send, read } = match()
  for (let i = 0; i < 60; i++) send('point', i < 14 ? 0 : 1)
  send('match', 1)
  send('serve', 0)
  // Three 11–9 wins and two 0–11 losses give a 33–49 point deficit.
  for (let i = 0; i < 82; i++) send('point', i < 33 ? 0 : 1)
  send('match', 0)
  expect(read().suggestedDifficulty).toBeNull()
})

test('replaying a match at identical ticks cannot inflate the rematch sample', () => {
  const { api, read } = match()
  const position = { x: 0, y: 0, z: 0 }
  function run(offset: number) {
    api.event({ tick: 1, kind: 'serve', side: 0, speed: 1, position })
    for (let i = 0; i < 50; i++) api.event({
      tick: 600 * (i + 1) + offset, kind: 'point', side: i < 31 ? 0 : 1, speed: 0, position,
    })
    api.event({ tick: 30000 + offset, kind: 'match', side: 0, speed: 0, position })
    return read()
  }
  const first = run(0)
  expect(first.suggestedDifficulty).toBeNull()
  for (let i = 0; i < 5; i++) {
    const repeated = run(0)
    expect(repeated.difficultySample).toEqual(first.difficultySample)
    expect(repeated.suggestedDifficulty).toBeNull()
    expect(repeated.fullMatch).toEqual({ played: 50, wins: 31 })
  }
  expect(run(1).difficultySample?.matches).toBe(2)
  expect(run(2).suggestedDifficulty).toBe('elite')
})

test('an exceptionally long game is reviewed alone and clears pooled history', () => {
  const { send, read } = match()
  for (const n of [50, 260, 50]) {
    send('serve', 0)
    for (let i = 0; i < n; i++) send('point', i % 2 ? 0 : 1)
    send('match', 0)
    expect(read().difficultySample).toEqual({ matches: 1, played: n, wins: n / 2 })
  }
})

test.each([0, 1] as const)('trace service bounces and the legal first reply from server %d', server => {
  const { send, read } = match()
  const other = server === 0 ? 1 : 0
  const sign = server === 0 ? 1 : -1
  function feed(depth: number) {
    send('serve', server)
    send('paddle', server)
    send('table', server, sign)
    send('table', other, -sign * depth)
  }
  feed(0.4)
  send('let', server)
  feed(0.68)
  send('paddle', other)
  send('net', other)
  send('table', other, -sign * 0.1)
  send('point', server)
  feed(0.681)
  send('paddle', other)
  send('table', server, sign)
  send('paddle', server)
  send('table', other, -sign)
  send('point', 0)
  const { serving, receiving } = read().servicePatterns
  expect(server === 0 ? serving : receiving).toEqual({
    close: { played: 1, returned: 0, won: +!server },
    beyond: { played: 1, returned: 1, won: 1 },
  })
})

test.each([
  [0, 'close', 0.56], [1, 'close', 0.56], [0, 'beyond', 1.03], [1, 'beyond', 1.03],
] as const)('server %d cannot move difficulty with %s serves alone', (server, band, depth) => {
  const { send, read } = match()
  const sign = server ? -1 : 1
  const other = server ? 0 : 1
  for (let i = 0; i < 20; i++) {
    send('serve', server)
    send('paddle', server)
    send('table', server, sign)
    send('table', other, -sign * depth)
    send('paddle', other)
    send('net', other)
    send('point', server)
    send('serve', other)
    send('point', i % 2 ? 0 : 1)
  }
  expect(read().suggestedDifficulty).toBeNull()
  send('match', server)
  expect(read().fullMatch).toEqual({ played: 40, wins: server === 0 ? 30 : 10 })
  expect(read().suggestedDifficulty).toBeNull()
  expect(read().serviceAdvice).toMatchObject({ server, band, unreturnedWins: 20 })
})

test('strong results away from the serve still support moving up', () => {
  const { send, read } = match()
  for (let i = 0; i < 20; i++) {
    send('serve', 0)
    send('table', 0, 0.96)
    send('table', 1, -0.59)
    send('point', 0)
    send('serve', 1)
    send('point', i < 15 ? 0 : 1)
  }
  send('match', 0)
  expect(read().suggestedDifficulty).toBe('elite')
})

test('a small edge beyond the serve is insufficient and must not bias the next match', () => {
  const { send, read } = match()
  for (let i = 0; i < 20; i++) {
    send('serve', 0)
    send('table', 0, 0.96)
    send('table', 1, -0.56)
    send('point', 0)
    send('serve', 1)
    send('point', i < 12 ? 0 : 1)
  }
  send('match', 0)
  expect(read().suggestedDifficulty).toBeNull()
  expect(read().serviceAdvice?.unreturnedWins).toBe(20)
  send('serve', 0)
  for (let i = 0; i < 40; i++) send('point', i < 22 ? 0 : 1)
  send('match', 0)
  expect(read().suggestedDifficulty).toBeNull()
  expect(read().difficultySample).toEqual({ played: 40, wins: 22, matches: 1 })
})

test.each([0, 3, 10, 21, 24])('count both depths together even with %d close deliveries', close => {
  const { send, read } = match()
  for (let i = 0; i < 24; i++) {
    send('serve', 0)
    send('table', 0, 1)
    send('table', 1, i < close ? -0.46 : -1.1)
    send('point', 0)
    send('serve', 1)
    send('point', i < 14 ? 0 : 1)
  }
  send('match', 0)
  const band = close === 0 ? 'beyond' : close === 24 ? 'close' : 'mixed'
  expect(read().suggestedDifficulty).toBeNull()
  expect(read().serviceAdvice).toMatchObject({ server: 0, band, close, unreturnedWins: 24 })
})

test.each([0, 1] as const)('separate third-ball failure from a later rally loss for server %d', server => {
  const { send, read } = match()
  const sign = server ? -1 : 1
  const other = server ? 0 : 1
  for (const landed of [false, true]) {
    send('serve', server)
    send('table', server, sign)
    send('table', other, -sign)
    send('paddle', other)
    send('table', server, sign)
    send('paddle', server)
    if (landed) {
      send('table', other, -sign)
      send('paddle', other)
      send('table', server, sign)
    }
    send('point', other)
  }
  const { serving, receiving } = read().followUp
  expect(server === 0 ? serving : receiving).toEqual({ returned: 2, thirdBalls: 1, thirdBallLosses: 1 })
})

test.each([0, 1] as const)('a single third-ball weakness on side %d gets practice advice first', server => {
  const { send, read } = match()
  const sign = server ? -1 : 1
  const other = server ? 0 : 1
  for (let i = 0; i < 20; i++) {
    send('serve', server)
    send('table', server, sign)
    send('table', other, -sign)
    send('paddle', other)
    send('table', server, sign)
    send('point', other)
    send('serve', other)
    send('point', i % 2 ? 0 : 1)
  }
  send('match', other)
  expect(read().suggestedDifficulty).toBeNull()
  expect(read().thirdBallAdvice).toMatchObject({ server, thirdBallLosses: 20 })
  send('serve', other)
  for (let i = 0; i < 40; i++) send('point', i < 22 ? other : server)
  send('match', other)
  expect(read().difficultySample?.matches).toBe(1)
})

test.each(['miss', 'own', 'net', 'other'] as const)('explain repeated %s losses after a legal return', cause => {
  const { send, read } = match()
  for (let i = 0; i < 20; ++i) {
    send('serve', 0)
    send('table', 0, 1)
    send('table', 1, -1)
    send('paddle', 1)
    send('table', 0, 0.84)
    if (cause !== 'miss') send('paddle', 0)
    if (cause === 'net') send('net', 0)
    if (cause === 'own' || cause === 'net') send('table', 0, 0.52)
    send('point', 1)
    send('serve', 1)
    send('point', i % 2 ? 0 : 1)
  }
  send('match', 1)
  expect(read().thirdBallAdvice?.cause).toBe(cause)
  expect(read().thirdBallAdvice?.losses[cause]).toBe(20)
  const wording = { miss: 'recover', net: 'net', own: 'deeper', other: 'middle' }
  expect(read().thirdBallAdvice?.cue.toLowerCase()).toContain(wording[cause])
  read().thirdBallAdvice!.losses[cause] = 0
  expect(read().thirdBallAdvice?.losses[cause]).toBe(20)
})

test('a third ball that clips the tape and lands is legal and a tied diagnosis stays general', () => {
  const { send, read } = match()
  for (let i = 0; i < 22; i++) {
    send('serve', 0)
    send('table', 0, 1)
    send('table', 1, -1)
    send('paddle', 1)
    send('table', 0, 0.72)
    send('paddle', 0)
    if (i >= 10) send('net', 0)
    send('table', i >= 20 ? 1 : 0, i >= 20 ? -1 : 0.7)
    send('point', i >= 20 ? 0 : 1)
    send('serve', 1)
    send('point', i % 2 ? 0 : 1)
  }
  send('match', 1)
  expect(read().followUp.serving.thirdBalls).toBe(2)
  expect(read().thirdBallAdvice).toMatchObject({
    losses: { net: 10, own: 10, miss: 0, other: 0 }, cause: null,
  })
  expect(read().thirdBallAdvice?.cue).not.toMatch(/net|deeper/)
})

function serviceCollapse(received: number, receiveWins: number, options: {
  level?: Difficulty, unknown?: boolean, winner?: Side
} = {}) {
  const { send, read } = match(options.level)
  for (let i = 0; i < 18; i++) {
    send('serve', 0)
    send('table', 0, 1)
    send('table', 1, -0.6)
    send('paddle', 1)
    send('table', 0, 1)
    send('point', 1)
  }
  for (let i = 0; i < received; i++) {
    if (!options.unknown) send('serve', 1)
    send('point', i < receiveWins ? 0 : 1)
  }
  expect(read().suggestedDifficulty).toBeNull()
  send('match', options.winner ?? 1)
  return read()
}

test.each([
  [16, 2, 'club'], [16, 3, null], [17, 2, 'club'], [18, 3, 'club'], [18, 4, null],
  [15, 0, null], [18, 9, null],
] as const)('distinguish a broader mismatch with %d receives and %d wins', (played, wins, expected) => {
  const report = serviceCollapse(played, wins)
  expect(report.suggestedDifficulty).toBe(expected)
  expect(report.thirdBallAdvice === null).toBe(expected !== null)
  expect(report.followUp.serving.thirdBallLosses).toBe(18)
  expect(report.fullMatch).toEqual({ played: played + 18, wins })
})

test('missing roles, contradictory official wins and the lowest level cannot trigger relief', () => {
  for (const settings of [{ level: 'club' }, { unknown: true }, { winner: 0 }] as const) {
    expect(serviceCollapse(18, 1, settings).suggestedDifficulty).toBeNull()
  }
  expect(serviceCollapse(18, 1, { level: 'club' }).thirdBallAdvice?.server).toBe(0)
  expect(serviceCollapse(18, 1, { level: 'elite' }).suggestedDifficulty).toBe('advanced')
})

test.each([0, 6, 12, 14, 15, 18])('opponent collapse requires productive serving wins (%d)', count => {
  const { send, read } = match()
  for (let i = 0; i < 18; i++) {
    send('serve', 1)
    send('table', 1, -1)
    send('table', 0, 0.6)
    send('paddle', 0)
    send('table', 1, -1)
    send('point', 0)
    send('serve', 0)
    send('table', 0, 1)
    send('table', 1, -0.6)
    if (i < count) {
      send('paddle', 1)
      send('table', 0, 1)
      send('paddle', 0)
      send('table', 1, -1)
    }
    send('point', 0)
  }
  send('match', 0)
  expect(read().suggestedDifficulty).toBe(count >= 15 ? 'elite' : null)
  if (count >= 15) {
    expect(read().difficultyReview).toMatchObject({ basis: 'rallyOnServe', wins: count, played: 18 })
  }
})

test.each([0, 1] as const)('two opening weaknesses cannot confirm each other for side %d', winner => {
  const loser = winner ? 0 : 1
  const z = winner ? -1 : 1
  const { send, read } = match()
  // Three games won 11–2, 11–1 and 11–2. Split the serve 20 to 18.
  for (const [game, losses] of [2, 1, 2].entries()) {
    for (let point = 0; point < 11 + losses; point++) {
      const server = (game + Math.floor(point / 2)) % 2 ? loser : winner
      const receiver = server ? 0 : 1
      const depth = server === winner ? z : -z
      send('serve', server)
      send('table', server, depth)
      send('table', receiver, -depth * (point % 2 ? 0.61 : 1.12))
      if (server === loser && point >= losses) {
        send('paddle', winner)
        send('table', loser, -z)
      } else if (server === winner && point < losses) {
        send('paddle', loser)
        send('table', winner, z)
      }
      send('point', point < losses ? loser : winner)
    }
    send('game', winner)
  }
  send('match', winner)
  expect(read().fullMatch).toEqual({ played: 38, wins: winner === 0 ? 33 : 5 })
  expect(read().suggestedDifficulty).toBeNull()
  expect(read().serviceAdvice?.unreturnedWins).toBe(16)
})

test('keep the full receiving sample and a useful correction next to a lower option', () => {
  const result = serviceCollapse(18, 2)
  expect(result.difficultyReview).toMatchObject({ basis: 'receive', wins: 2, played: 18 })
  expect(result.difficultyReview?.cue).toContain('2 of 18')
  expect(result.difficultyReview?.focus).toContain('Recover')
  expect(result.thirdBallAdvice).toBeNull()
  expect(serviceCollapse(18, 8).difficultyReview).toBeNull()
})

test('explain a pooled step with its own sample without changing the active level', () => {
  const { send, api, read } = match()
  for (let game = 0; game < 2; game++) {
    send('serve', 0)
    for (let j = 0; j < 40; j++) send('point', j < 27 ? 0 : 1)
    expect(read().difficultyReview).toBeNull()
    send('match', 0)
  }
  expect(read().difficultyReview).toMatchObject({ basis: 'points', wins: 54, played: 80, focus: null })
  expect(read().difficultyReview?.cue).toContain('2 matches')
  expect(read().suggestedDifficulty).toBe('elite')
  expect(api.read().settings.difficulty).toBe('advanced')
  const report = read().difficultyReview!
  report.wins = 0
  expect(read().difficultyReview!.wins).toBe(54)
  send('serve', 0)
  expect(read().difficultyReview).toBeNull()
})

test('a twentieth receive cannot turn a weaker deficit into stronger evidence', () => {
  for (const [points, wins] of [[18, 4], [19, 4], [20, 5], [21, 5]]) {
    const report = serviceCollapse(points, wins)
    expect(report.suggestedDifficulty).toBeNull()
    expect(report.thirdBallAdvice?.server).toBe(0)
  }
  const strong = serviceCollapse(20, 4)
  expect(strong.suggestedDifficulty).toBe('club')
  expect(strong.difficultyReview).toMatchObject({ basis: 'receive', played: 20, wins: 4 })
})
