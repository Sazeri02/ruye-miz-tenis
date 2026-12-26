import { renderSpace } from './space'

// Transfer ownership once. Never synthesize an audience on the game thread.
self.onmessage = (e: MessageEvent<number>) => {
  const space = renderSpace(e.data)
  const channels = [...space.ir, ...space.bed, ...space.reactions.flat()]
  self.postMessage(space, { transfer: channels.map(x => x.buffer) })
}
