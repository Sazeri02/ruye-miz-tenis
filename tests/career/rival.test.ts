import { expect, it } from 'vitest'
import { advance, exportCareer, headToHead, importCareer, nextMatch, startCareer } from '../../src/career'

it('rebuilds the entire series beyond 24 results, preserving cards and the real opponent', () => {
  let save = startCareer({ name: 'Lina Chen', hand: 'left', style: 'attack' })
  const first = save.state
  for (let i = 0; i < 32; i++) {
    save = advance(advance(save, 'rest'), 'rest')
    const match = nextMatch(save.state)!
    const rival = i < 4 ? 'Lina Chen' : 'Omar Rafi'
    if (i === 0) {
      expect(match.opponent).toBe('Ines Valo')
      save = advance(save, { id: match.id, games: [3, 0], rival, card: [[11, 7], [11, 6], [11, 3]] })
    }
    save = advance(save, { id: nextMatch(save.state)!.id, games: [1, 3], rival: i ? rival : 'Hana Kiri' })
  }
  expect(first.rivals).toEqual([])
  expect(save.state.results.some(m => m.opponent === 'Lina Chen')).toBe(false)
  const encoded = exportCareer(save)
  expect(encoded).not.toContain('rivals')
  const restored = importCareer(encoded).state
  expect(restored).toEqual(save.state)
  expect(headToHead(restored, 'Ines Valo')).toBeUndefined()
  const series = headToHead(restored, 'Lina Chen')!
  expect(series).toMatchObject({ wins: 1, losses: 3, gamesWon: 6, gamesLost: 9 })
  expect(series.recent.map(m => m.week)).toEqual([4, 3, 2])
  expect(headToHead(restored, 'Omar Rafi')!.losses).toBe(28)
  expect(restored.rivals.reduce((sum, r) => sum + r.wins + r.losses, 0)).toBe(33)
})
