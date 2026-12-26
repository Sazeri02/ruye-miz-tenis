import type { StudioEvent } from '../contracts'

export const shortZoneM = 0.48

/** Single source of truth for a near-side return in practice and match analysis. */
export function createReturnObserver() {
  let stage: 'waiting' | 'incoming' | 'received' | 'struck' = 'waiting'

  let feedDepthM = 0

  function finish<T>(outcome: T) {
    stage = 'waiting'
    return { ...outcome, feedDepthM }
  }

  function observe(event: StudioEvent) {
    switch (event.kind) {
      case 'let':
        stage = 'waiting'
        return
      case 'serve':
        stage = event.side === 1 ? 'incoming' : 'waiting'
        return
      case 'table': {
        // Event.side is the actor. The bounce position determines the receiving half.
        const { x, z } = event.position
        if (!Number.isFinite(x) || !Number.isFinite(z) || z === 0) return
        if (stage === 'struck') {
          if (z > 0) return finish({ kind: 'fault' } as const)
          return finish({ kind: 'landed', x, z } as const)
        }
        if (z > 0) {
          if (stage === 'received') return finish({ kind: 'miss' } as const)
          if (stage === 'incoming') {
            stage = 'received'
            feedDepthM = z
          }
        }
        return
      }
      case 'paddle':
        if (event.side === 1 && stage === 'waiting') stage = 'incoming'
        if (event.side === 0 && stage === 'received') stage = 'struck'
        return
      case 'floor':
      case 'point':
        if (stage === 'struck') return finish({ kind: 'fault' } as const)
        if (stage === 'received') return finish({ kind: 'miss' } as const)
        stage = 'waiting'
        return
      // A net clip can still land legally. Resolve on bounce or end of rally.
    }
  }
  return { observe, stage: () => stage }
}
