// The ordinary suite also runs on partial checkouts before Emscripten setup.
// A release review needs the production engine and every opt-in test.
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { verifyArtifacts } from './artifacts.mjs'

for (const path of ['dist/index.html', 'dist/wasm/studio.mjs', 'dist/wasm/studio.wasm']) {
  if (!existsSync(path)) throw Error('Missing ' + path + '. Run npm run release first.')
}
await verifyArtifacts()
const result = spawnSync(process.execPath, [
  'node_modules/vitest/vitest.mjs', 'run', '--maxWorkers=2', '--testTimeout=60000',
  ...process.argv.slice(2),
], {
  stdio: 'inherit',
  env: { ...process.env, QA_RELEASE: '1', ANIMATION_RELEASE: '1', AUDIO_NATIVE: '1' },
})
if (result.error) throw result.error
process.exitCode = result.status ?? 1
