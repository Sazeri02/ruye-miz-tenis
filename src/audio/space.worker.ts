import { renderSpace } from './space'
import { renderBank } from './synthesis'

// Deliver the short cues first so the longer ambience render never blocks a
// serve. If the first stroke beats this worker the mixer can still play it.
self.onmessage = (e: MessageEvent<number>) => {
  const bank = renderBank()
  self.postMessage(bank, { transfer: Array.from(bank.values(), data => data.buffer) })
  const space = renderSpace(e.data)
  const channels = [...space.ir, ...space.bed, ...space.reactions.flat()]
  self.postMessage(space, { transfer: channels.map(x => x.buffer) })
}
