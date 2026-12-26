import { measureReceive, type ReceiveReading } from './reception'
import { HZ, TABLE, type Snapshot, type StudioEvent } from '../contracts'

export const shortZoneM = 0.48

/** Single source of truth for a near-side return in practice and match analysis. */
export function createReturnObserver() {
  let stage: 'waiting' | 'incoming' | 'received' | 'struck' = 'waiting'

  let feedDepthM = 0
  let feedXM = 0
  let onServe = false
  let bounceTick = -1
  let bounceToContactMs: number | null = null
  let earlyCandidate: number | null = null
  let earlyLoss = false
  let reading: ReceiveReading | null = null
  let incomingTick: number | null = null
  let contact: { exchangeMs: number, heightM: number } | null = null

  function finish<T>(outcome: T) {
    stage = 'waiting'
    const result = { ...outcome, feedDepthM, feedXM, contact, reading, bounceToContactMs, onServe }
    onServe = false
    reading = null
    bounceToContactMs = null
    incomingTick = null
    contact = null
    return result
  }

  function observe(event: StudioEvent, state?: Snapshot) {
    // Only attribute a pre-bounce loss when the official point immediately
    // confirms a near contact over the table. The drill still needs a bounce.
    earlyLoss = earlyCandidate === event.tick && event.kind === 'point' && event.side === 1
    earlyCandidate = null
    switch (event.kind) {
      case 'let':
      case 'serve':
        reading = null
        bounceToContactMs = null
        incomingTick = null
        contact = null
        onServe = event.kind === 'serve' && event.side === 1
        stage = onServe ? 'incoming' : 'waiting'
        return
      case 'table': {
        // Event.side is the actor. The bounce position determines the receiving half.
        const { x, z } = event.position
        if (!Number.isFinite(x) || !Number.isFinite(z) || z === 0) return
        if (stage === 'struck') {
          if (z > 0) return finish({ kind: 'fault' } as const)
          // A confirmed edge impact reports the centre of the ball. Measure
          // the surface contact without expanding any internal target line.
          const edgeX = Math.max(-TABLE.width / 2, Math.min(x, TABLE.width / 2))
          const edgeZ = Math.max(-TABLE.length / 2, z)
          const onEdge = Math.hypot(edgeX - x, edgeZ - z) <= TABLE.ballRadius
          return finish({ kind: 'landed', x: onEdge ? edgeX : x, z: onEdge ? edgeZ : z } as const)
        }
        if (z > 0) {
          if (stage === 'received') return finish({ kind: 'miss' } as const)
          if (stage === 'incoming') {
            stage = 'received'
            feedDepthM = z
            feedXM = x
            bounceTick = event.tick
            reading = measureReceive(event, state)
          }
        }
        return
      }
      case 'paddle':
        if (event.side === 1 && (stage === 'waiting' || stage === 'incoming')) {
          incomingTick = event.tick
          stage = 'incoming'
        }
        if (event.side === 0 && stage === 'incoming' && incomingTick !== null && event.tick > incomingTick) {
          const { x, y, z } = event.position
          if (Number.isFinite(y) && y > TABLE.height + TABLE.ballRadius &&
              Math.abs(x) <= TABLE.width / 2 - TABLE.ballRadius &&
              z > 0 && z <= TABLE.length / 2 - TABLE.ballRadius) earlyCandidate = event.tick
        }
        if (event.side === 0 && stage === 'received') {
          stage = 'struck'
          // A post-tick snapshot can already include the blade response.
          if (event.tick === bounceTick) reading = null
          if (Number.isSafeInteger(event.tick) && Number.isSafeInteger(bounceTick) && event.tick > bounceTick) {
            bounceToContactMs = (event.tick - bounceTick) * 1000 / HZ
          }
          if (incomingTick !== null && event.tick > incomingTick && Number.isFinite(event.position.y)) {
            contact = {
              exchangeMs: (event.tick - incomingTick) / HZ * 1000,
              heightM: event.position.y - TABLE.height - TABLE.netHeight,
            }
          }
        }
        return
      case 'floor':
      case 'point':
        if (stage === 'struck') return finish({ kind: 'fault' } as const)
        if (stage === 'received') return finish({ kind: 'miss' } as const)
        stage = 'waiting'
        onServe = false
        return
      // A net clip can still land legally. Resolve on bounce or end of rally.
    }
  }
  return { observe, stage: () => stage, earlyLoss: () => earlyLoss }
}
