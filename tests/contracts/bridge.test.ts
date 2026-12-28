import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test, vi } from 'vitest'
import { decode, loadEngine } from '../../src/app/engine'
import * as assets from '../../src/app/engineAssets'

const root = fileURLToPath(new URL('../../', import.meta.url))
const compiler = process.env.CXX || 'c++'
const flags = ['-std=c++17', '-O2', '-UNDEBUG', '-ffp-contract=off', '-Inative', 'tests/contracts/bridge.cpp']
const kinds = ['paddle', 'table', 'net', 'floor', 'serve', 'point', 'let', 'game', 'match']

// Independent v1 oracle. Preserve one value that cannot round-trip through a float.
const precise = .125 + 2 ** -40
const frames = [
  { phase: 'ready', tick: 1, count: 0,
    input: [precise, -.25, .375, -.5, .625, -.75, 0, -3],
    echo: [precise, -.25, .375, -.5, .625, -.75, 0, 1] },
  { phase: 'rally', tick: 2, count: 16,
    input: [-2, 2, -3, 3, -4, 4, 9, 0], echo: [-1, 1, -1, 1, 0, 1, 1, 0] },
  { phase: 'point', tick: 3, count: 0,
    input: [NaN, Infinity, -Infinity, NaN, Infinity, -Infinity, 0, 0],
    echo: [0, 0, 0, 0, 0, 0, 0, 0] },
  { phase: 'game', tick: 4, count: 1,
    input: [2, -2, 3, -3, 4, -4, 1, 1], echo: [1, -1, 1, -1, 1, -1, 1, 1] },
  { phase: 'match', tick: 0xffffffff, count: 3,
    input: [-1, 1, -.5, .5, 1, -1, 0, 0], echo: [-1, 1, -.5, .5, 1, -1, 0, 0] },
]

function checkFrame(data: Float64Array, index: number) {
  const { phase, tick, count, echo } = frames[index]
  const records = Array.from({ length: count }, (_, i) =>
    [tick, i % 9, i % 2, i + .125, -i - .25, i + .375, i + .5])
  expect([...data], phase + ' v1 packet').toEqual([
    1, 240, tick, index, index % 2, 10, 12, 2, 3,
    ...echo, -17.125,
    18, 19, 20, 21, 22, 23, 24, 25, 26, 27,
    28, 29, 30, 31, 32, 33, 34, 35, 36, 37,
    count, ...records.flat()
  ])
  const packet = decode(data)
  expect(packet.state).toMatchObject({
    phase, tick, server: index % 2, score: [10, 12], games: [2, 3],
    ball: {
      position: { x: echo[0], y: echo[1], z: echo[2] },
      velocity: { x: echo[3], y: echo[4], z: echo[5] },
      spin: { x: echo[6], y: echo[7], z: -17.125 }
    }
  })
  expect(packet.events).toEqual(records.map(([tick, kind, side, x, y, z, speed]) =>
    ({ tick, kind: kinds[kind], side, position: { x, y, z }, speed })))
  return packet
}

function buildDir() {
  const dir = join(root, 'build')
  mkdirSync(dir, { recursive: true })
  return mkdtempSync(join(dir, 'contract-'))
}

// Like the native match tests, run before Emscripten setup in CI.
const probe: NodeJS.ErrnoException | undefined = spawnSync(compiler, ['--version']).error
test.skipIf(probe?.code === 'ENOENT')('native C bridge emits the v1 packet independently of engine features', () => {
  const dir = buildDir()
  try {
    const exe = join(dir, process.platform === 'win32' ? 'bridge.exe' : 'bridge')
    execFileSync(compiler, [...flags, '-o', exe], { cwd: root, timeout: 30000 })
    const input = frames.map(f => f.input.join(' ')).join('\n') + '\n'
    const trace = execFileSync(exe, ['--trace'], { input, encoding: 'utf8', timeout: 5000 })
    const rows = trace.trim().split('\n')
    expect(rows).toHaveLength(frames.length)
    rows.forEach((row, i) => checkFrame(Float64Array.from(row.trim().split(/\s+/), Number), i))
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 40000)

// With emsdk activated, also exercise the real JS→WASM→host path. Only
// substitute asset discovery, so the game never loads the fixture binary.
test.runIf(process.env.EMSDK)('WASM host commands, reset and replay agree with v1', async () => {
  const dir = buildDir()
  const loader = vi.spyOn(assets, 'loadEngineAssets')
  try {
    const module = join(dir, 'bridge.cjs')
    const replay = join(root, 'native/engine/src/replay.cpp')
    const sources = existsSync(replay) ? [replay] : []
    execFileSync('em++', [...flags, ...sources, '--no-entry', '-sMODULARIZE=1',
      '-sEXPORTED_FUNCTIONS=_tt_hz,_tt_reset,_tt_step', '-sEXPORTED_RUNTIME_METHODS=HEAPF64',
      '-o', module], { cwd: root, timeout: 60000 })
    type Wasm = Awaited<ReturnType<typeof assets.loadEngineAssets>>['wasm'] & {
      _tt_engine_replay(tick: number, alpha: number): number
    }
    const init: () => Promise<Wasm> = createRequire(import.meta.url)(module)
    const wasm = await init()
    expect(wasm._tt_hz()).toBe(240)
    loader.mockResolvedValue({ wasm, features: undefined })
    const host = await loadEngine()
    expect(host.competition).toBe(false)
    const initial = host.reset(0xfedcba98)
    expect(initial.ball.position.x).toBe(0xfedcba98)
    const packets = frames.map(({ input }) => {
      const [moveX, moveZ, aimX, aimZ, power, spin, swing, serve] = input
      return host.step({ moveX, moveZ, aimX, aimZ, power, spin, swing: !!swing, serve: !!serve })
    })

    // Reset immediately after an event batch and read the raw heap again.
    function copy(ptr: number, count: number) {
      expect(ptr).toBeGreaterThan(0)
      expect(ptr % 8).toBe(0)
      const start = ptr / 8
      return wasm.HEAPF64.slice(start, start + 39 + 7 * count)
    }
    const reset = copy(wasm._tt_reset(0xfedcba98), 0)
    expect(decode(reset)).toEqual({ state: initial, events: [] })
    frames.forEach(({ input, tick, count }, i) => {
      const live = wasm._tt_step(...input)
      const data = copy(live, count)
      expect(packets[i]).toEqual(checkFrame(data, i))
      if (sources.length) {
        const seek = wasm._tt_engine_replay(tick, 1)
        expect(seek).not.toBe(live)
        expect(copy(seek, count)).toEqual(data)
      }
    })
  } finally {
    loader.mockRestore()
    rmSync(dir, { recursive: true, force: true })
  }
}, 70000)
