import { HZ, type InputCommand, type Snapshot, type StudioEvent } from '../contracts'
import { EngineLoadError, loadEngineAssets } from './engineAssets'

const phases = ['ready', 'rally', 'point', 'game', 'match'] as const
const kinds = ['paddle', 'table', 'net', 'floor', 'serve', 'point', 'let', 'game', 'match'] as const

// Share the readers across ticks. Only the cursor borrows native memory,
// and each call returns independent snapshots and events for module hooks.
interface Cursor { data: Float64Array; index: number }

function read(p: Cursor) {
  const v = p.data[p.index++]
  if (!Number.isFinite(v)) throw Error('Invalid engine state')
  return v
}

function integer(p: Cursor, limit: number) {
  const v = read(p)
  if (!Number.isInteger(v) || v < 0 || v >= limit) throw Error('Invalid engine index')
  return v
}

function vec(p: Cursor) {
  return { x: read(p), y: read(p), z: read(p) }
}

function player(p: Cursor) {
  return {
    position: vec(p), paddle: vec(p),
    rotation: { x: read(p), y: read(p), z: read(p), w: read(p) }
  }
}

export function decode(data: Float64Array, byteOffset = 0) {
  const p = { data, index: byteOffset / Float64Array.BYTES_PER_ELEMENT }
  if (read(p) !== 1 || read(p) !== HZ) throw Error('Incompatible engine version or timestep')
  const state: Snapshot = {
    tick: integer(p, 2 ** 32), phase: phases[integer(p, phases.length)], server: integer(p, 2) as 0 | 1,
    score: [read(p), read(p)], games: [read(p), read(p)],
    ball: { position: vec(p), velocity: vec(p), spin: vec(p) }, players: [player(p), player(p)]
  }
  const count = integer(p, 17)
  const events: StudioEvent[] = []
  for (let n = 0; n < count; ++n) {
    events.push({
      tick: integer(p, 2 ** 32), kind: kinds[integer(p, kinds.length)], side: integer(p, 2) as 0 | 1,
      position: vec(p), speed: read(p)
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
    exhibitionBestOf: wasm._tt_engine_best_of?.(),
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
