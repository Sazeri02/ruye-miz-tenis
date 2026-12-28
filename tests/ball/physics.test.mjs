import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

// The default test run precedes SDK setup. Use the same C++ assertions
// as the standalone native and WASM physics fixtures.
const cwd = fileURLToPath(new URL('../../', import.meta.url))
const compiler = process.env.CXX || 'c++'
const available = !spawnSync(compiler, ['--version']).error

test.skipIf(!available)('ball calibration, spin transfer and edge contacts repeat exactly', () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-ball-'))
  try {
    const binary = join(dir, 'physics')
    execFileSync(compiler, [
      '-std=c++17', '-O2', '-ffp-contract=off', '-UNDEBUG', '-Inative',
      'native/ball/src/ball.cpp', 'native/ball/tests/physics.cpp', '-o', binary
    ], { cwd, timeout: 90000 })
    const run = () => execFileSync(binary, { cwd, encoding: 'utf8', timeout: 30000 })
    const report = run()
    expect(report).toContain('Rim tangencies')
    expect(run()).toBe(report)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 160000)
