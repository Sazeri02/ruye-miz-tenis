import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const compiler = process.env.CXX || 'c++'
const unavailable = spawnSync(compiler, ['--version']).error?.code === 'ENOENT'

test.skipIf(unavailable)('net grazing, rebound energy and score event order', () => {
  const build = join(root, 'build')
  mkdirSync(build, { recursive: true })
  const dir = mkdtempSync(join(build, 'net-'))
  const options = { cwd: root, encoding: 'utf8', timeout: 60000 }
  function run(cxx, wasm) {
    const out = join(dir, wasm ? 'net.cjs' : process.platform === 'win32' ? 'net.exe' : 'net')
    execFileSync(cxx, [
      '-std=c++17', '-O2', '-ffp-contract=off', '-UNDEBUG', '-Inative',
      'native/ball/tests/net.cpp', 'native/ball/src/ball.cpp', 'native/match/src/studio.cpp',
      '-o', out
    ], options)
    return wasm ? execFileSync(process.execPath, [out], options) : execFileSync(out, [], options)
  }
  try {
    const native = run(compiler, false)
    expect(native).toContain('event order and service rulings passed')
    if (process.env.EMSDK) expect(run('em++', true)).toBe(native)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 150000)
