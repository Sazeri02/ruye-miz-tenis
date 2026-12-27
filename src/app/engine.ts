import { HZ, type InputCommand, type Snapshot, type StudioEvent } from '../contracts'

interface Wasm {
  HEAPF64: Float64Array
  _tt_hz(): number
  _tt_engine_features?(): number
  _tt_reset(seed: number): number
  _tt_step(...input: number[]): number
}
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

export async function loadEngine() {
  const url = new URL(import.meta.env.BASE_URL + 'wasm/studio.mjs', document.baseURI)
  const { default: init } = await import(/* @vite-ignore */ url.href)
  const wasm: Wasm = await init()
  if (wasm._tt_hz() !== HZ) throw Error('Engine timestep mismatch')
  const load = (ptr: number) => decode(wasm.HEAPF64, ptr)
  return {
    competition: supportsCompetition(wasm._tt_engine_features?.()),
    reset: (seed: number) => load(wasm._tt_reset(seed)).state,
    step: (c: InputCommand) => load(wasm._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ,
      c.power, c.spin, +c.swing, +c.serve))
  }
}
