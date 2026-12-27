import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'

const compiler = process.env.CXX || 'c++'
const unavailable = spawnSync(compiler, ['--version']).error?.code === 'ENOENT'

// The native CI job runs before SDK activation. Also compare the calibrated
// flights under Emscripten when running in a release environment.
test.skipIf(unavailable)('ball air forces and 240 Hz reference trajectories', () => {
  const dir = mkdtempSync(join(tmpdir(), 'ball-flight-'))
  const options = { encoding: 'utf8', timeout: 60000 }
  const flags = ['-std=c++17', '-O2', '-UNDEBUG', '-ffp-contract=off', '-Inative',
    'native/ball/tests/aerodynamics.cpp', '-o']
  try {
    const native = join(dir, process.platform === 'win32' ? 'flight.exe' : 'flight')
    execFileSync(compiler, [...flags, native], options)
    const output = execFileSync(native, [], options)
    const ledger = JSON.parse(readFileSync('docs/reference/observations.json', 'utf8'))
    const { speed_m_s, angle_deg, spin_rpm } = ledger.counter_loop.outgoing
    expect(output).toContain(`Counter-loop magnitudes ${speed_m_s} ${Math.abs(angle_deg)} ${spin_rpm}`)
    if (process.env.EMSDK) {
      const wasm = join(dir, 'flight.cjs')
      execFileSync('em++', [...flags, wasm], options)
      expect(execFileSync(process.execPath, [wasm], options)).toBe(output)
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 150000)
