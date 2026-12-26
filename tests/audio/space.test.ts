import { expect, it } from 'vitest'
import { prepareSpace, renderSpace, type Space } from '../../src/audio/space'

it('can cancel a blocked-worker fallback and reproduce the offline venue in slices', async () => {
  let cancelled = false
  const cancel = prepareSpace(48000, () => { cancelled = true })
  cancel()
  const streamed = await new Promise<Space>(resolve => prepareSpace(44100, resolve))
  const offline = renderSpace(44100)
  const channels = (s: Space) => [...s.ir, ...s.bed, ...s.reactions.flat()]
  const expected = channels(offline)
  channels(streamed).forEach((signal, index) => {
    expect(signal.length).toBe(expected[index].length)
    expect(signal.every((sample, i) => sample === expected[index][i])).toBe(true)
  })
  expect(cancelled).toBe(false)
})
