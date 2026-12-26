import type { InputCommand, Snapshot, StudioEvent } from '../contracts'
import { HZ } from '../contracts'
import { assertTableReset, nativeTable } from './native'
import type { TableRequest, TableReply } from './worker'

interface Wasm {
  HEAPF64: Float64Array
  _tt_hz(): number
  _tt_reset(seed: number): number
  _tt_step(...args: number[]): number
  _tt_engine_features(): number
}
interface Decoder {
  decode(data: Float64Array, offset: number): { state: Snapshot, events: StudioEvent[] }
}
interface Opponent {
  createModule(): {
    bind(wasm: Wasm, seed: number, skill: 'advanced', side: 0): void
    command(state: Snapshot): InputCommand
  }
}

// Resolve optional peer adapters at build time so a partial checkout still builds.
const engine = import.meta.glob<Decoder>('../app/engine.ts', { eager: true })['../app/engine.ts']
const ai = import.meta.glob<Opponent>('../ai/index.ts', { eager: true })['../ai/index.ts']

async function initialize(url: string) {
  if (!engine || !ai) throw new Error('Missing engine or AI integration')
  const { default: init } = await import(/* @vite-ignore */ url)
  const wasm: Wasm = await init()
  if (wasm._tt_hz() !== HZ || (wasm._tt_engine_features?.() & 31) !== 31) {
    throw new Error('Incomplete native engine')
  }
  const cpu = ai.createModule()
  // Exercise native exports on this isolated worker before offering the mode.
  cpu.bind(wasm, 0, 'advanced', 0)
  const initial = engine.decode(wasm.HEAPF64, wasm._tt_reset(0)).state
  assertTableReset(initial)
  const command = cpu.command(initial)
  const after = wasm._tt_step(command.moveX, command.moveZ, command.aimX, command.aimZ,
    command.power, command.spin, +command.swing, +command.serve)
  if (engine.decode(wasm.HEAPF64, after).state.tick !== 1) {
    throw new Error('Invalid engine startup')
  }
  return nativeTable({
    reset(seed, bestOf) {
      if (bestOf !== 5) throw new Error('The v1 native engine supports best of five')
      cpu.bind(wasm, seed ^ 12345, 'advanced', 0)
      const offset = wasm._tt_reset(seed)
      return engine.decode(wasm.HEAPF64, offset).state
    },
    command: state => cpu.command(state),
    step(c) {
      const offset = wasm._tt_step(c.moveX, c.moveZ, c.aimX, c.aimZ, c.power, c.spin, +c.swing, +c.serve)
      return engine.decode(wasm.HEAPF64, offset)
    },
  }, { yieldControl: async () => {} })
}

let table: Awaited<ReturnType<typeof initialize>> | undefined
self.onmessage = async ({ data }: MessageEvent<TableRequest>) => {
  let reply: TableReply
  try {
    table ??= await initialize(data.wasmUrl)
    reply = 'check' in data ? { ready: true } : { matchId: data.match.id, games: await table(data.match, data.event) }
  } catch (error) {
    reply = { error: error instanceof Error ? error.message : 'Native simulation failed' }
  }
  self.postMessage(reply)
}
