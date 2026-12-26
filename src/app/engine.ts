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
    score: [integer(2 ** 31), integer(2 ** 31)], games: [integer(2 ** 31), integer(2 ** 31)],
    ball: { position: vec(), velocity: vec(), spin: vec() }, players: [player(), player()]
  }
  const count = integer(17)
  const events: StudioEvent[] = []
  for (let n = 0; n < count; ++n) {
    const event = {
      tick: integer(2 ** 32), kind: kinds[integer(kinds.length)], side: integer(2) as 0 | 1,
      position: vec(), speed: read()
    }
    if (event.tick !== state.tick || event.speed < 0) throw Error('Invalid engine event')
    events.push(event)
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
