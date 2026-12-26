import { describe, expect, it } from 'vitest'
import { entryName } from '../../src/ui/registration'

describe('Tournament player identity', () => {
  it('keeps original scripts and canonicalizes visible spacing', () => {
    expect(entryName('  نور   Renée  ', [])).toEqual({ name: 'نور Renée' })
    expect(entryName('e\u0301', [])).toEqual({ name: 'é' })
  })

  it('matches the career limit in Unicode code points', () => {
    expect(entryName('𐐀'.repeat(28), []).name).toHaveLength(56)
    expect(entryName('𐐀'.repeat(29), []).problem).toBeTruthy()
  })

  it('protects both score rows against invisible or repeated labels', () => {
    for (const value of ['\u200b', '\u034f', 'Dara\u00a0Veil', 'Dara\u2060 Veil', 'Ｄara Veil']) {
      expect(entryName(value, ['Dara Veil']).problem).toBeTruthy()
    }
    expect(entryName('می\u200cنا', []).name).toBe('می\u200cنا')
  })

  it('rejects unreadable, malformed and ambiguous entries', () => {
    for (const value of ['  ', 'A\u202eB', 'A\u0000B', '\ud800', '  darA   veil ', 'RENE\u0301E']) {
      expect(entryName(value, ['Dara Veil', 'Renée']).problem).toBeTruthy()
    }
  })
})
