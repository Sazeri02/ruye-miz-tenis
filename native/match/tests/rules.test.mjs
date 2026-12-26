import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, rmdirSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const root = fileURLToPath(new URL('../../../', import.meta.url))
const compiler = process.env.CXX || 'c++'
const unavailable = spawnSync(compiler, ['--version']).error?.code === 'ENOENT'
const flags = [
  '-std=c++17', '-ffp-contract=off', '-Wall', '-Wextra', '-Werror', '-pedantic',
  '-Inative', 'native/match/src/studio.cpp', 'native/match/tests/match_test.cpp'
]

function runSuite(cxx, wasm = false) {
  const parent = join(root, 'build')
  mkdirSync(parent, { recursive: true })
  const dir = mkdtempSync(join(parent, 'match-test-'))
  const file = join(dir, wasm ? 'rules.cjs' : process.platform === 'win32' ? 'rules.exe' : 'rules')
  const options = { cwd: root, encoding: 'utf8', timeout: 60000 }
  try {
    execFileSync(cxx, [...flags, '-O1', '-o', file], options)
    return wasm ? execFileSync(process.execPath, [file], options) : execFileSync(file, [], options)
  } finally {
    for (const path of [file, join(dir, 'rules.wasm')]) {
      if (existsSync(path)) unlinkSync(path)
    }
    rmdirSync(dir)
  }
}

// Browser-only contributors may have neither toolchain. CI's native CMake
// compiler is available before emsdk is activated. Test Wasm parity when set up.
test.skipIf(unavailable)('C++17 singles rulings and complete-match oracle', () => {
  const native = runSuite(compiler)
  expect(native).toContain('1024 matches, 64310 points')
  expect(native).toMatch(/match: [0-9]+ checks passed/)
  if (process.env.EMSDK) expect(runSuite('em++', true)).toBe(native)
}, 150000)
