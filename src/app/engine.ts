import { HZ, type InputCommand, type Snapshot, type StudioEvent } from '../contracts'
import { EngineLoadError, loadEngineAssets } from './engineAssets'

const phases = ['ready', 'rally', 'point', 'game', 'match'] as const
const kinds = ['paddle', 'table', 'net', 'floor', 'serve', 'point', 'let', 'game', 'match'] as const

export function decode(data: Float64Array, byteOffset = 0) {
  let i = byteOffset / 8
  const read = () => {
    const v = data[i++]
    if (!Number.isFinite(v)) throw Error('Invalid engine state')
    return v
  }
  const integer = (limit: number) => {
    const v = read()
    if (!Number.isInteger(v) || v < 0 || v >= limit) throw Error('Invalid engine index')
    return v
  }
  const vec = () => ({ x: read(), y: read(), z: read() })
  const player = () => ({ position: vec(), paddle: vec(), rotation: { ...vec(), w: read() } })
  if (read() !== 1 || read() !== HZ) throw Error('Incompatible engine version or timestep')
  const state: Snapshot = {
    tick: integer(2 ** 32), phase: phases[integer(phases.length)], server: integer(2) as 0 | 1,
    score: [read(), read()], games: [read(), read()],
    ball: { position: vec(), velocity: vec(), spin: vec() }, players: [player(), player()]
  }
  const count = integer(17)
  const events: StudioEvent[] = []
  for (let n = 0; n < count; ++n) {
    events.push({
      tick: integer(2 ** 32), kind: kinds[integer(kinds.length)], side: integer(2) as 0 | 1,
      position: vec(), speed: read()
    })
  }
  return { state, events }
}

// Native Features in engine/components.hpp. A partial build can display
// exhibitions, but cannot authoritatively advance a scored circuit.
const matchFeatures = 1 | 2 | 4 | 8 | 16 // movement, CPU, ball, paddle, match
export function supportsCompetition(features = 0) {
  return Number.isInteger(features) && features >= 0 && features <= 0xffffffff &&
    (features & matchFeatures) === matchFeatures
}

export async function loadEngine(retry?: number) {
  const { wasm, features } = await loadEngineAssets(retry)
  const load = (ptr: number) => decode(wasm.HEAPF64, ptr)
  return {
    competition: supportsCompetition(features),
    reset(seed: number) {
      try {
        return load(wasm._tt_reset(seed)).state
      } catch (cause) {
        throw new EngineLoadError('incompatible', 'Invalid engine reset packet', cause)
      }
    },
    step: (c: InputCommand) => load(wasm._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ,
      c.power, c.spin, +c.swing, +c.serve))
  }
}
