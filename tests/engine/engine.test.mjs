import { execFileSync, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

// npm test runs before emsdk setup in CI. Keep the full compiler/peer
// matrix in run.sh and use the same native assertions on the normal path.
const cwd = fileURLToPath(new URL('../../', import.meta.url))
const hasTool = name => !spawnSync(name, ['--version']).error
const available = hasTool('bash') && hasTool(process.env.CXX || 'c++')
test.skipIf(!available)('authoritative native clock, transactions and replay', () => {
  const log = execFileSync('bash', ['tests/engine/run.sh', '--native'], {
    cwd, encoding: 'utf8', timeout: 150000
  })
  expect(log).toContain('10 frame rates x 600 s')
  expect(log).toContain('transactional systems')
  expect(log).toContain('4097 ticks, ring wrap')
}, 160000)
