import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export async function verifyArtifacts(root = '.') {
  for (const file of ['studio.mjs', 'studio.wasm']) {
    const bundled = readFileSync(resolve(root, 'dist/wasm', file))
    const source = readFileSync(resolve(root, 'public/wasm', file))
    assert.ok(source.length && source.equals(bundled),
      'Stale dist/wasm/' + file + '. Run npm run release before verifying.')
    if (file.endsWith('.wasm')) assert.ok(WebAssembly.validate(bundled), 'Invalid WASM binary')
  }
  const { default: init } = await import(pathToFileURL(resolve(root, 'dist/wasm/studio.mjs')))
  const engine = await init()
  assert.equal(engine._tt_hz(), 240)
  assert.equal(engine._tt_engine_features?.() & 31, 31, 'Release is missing simulation components')
  const offset = engine._tt_reset(1) / 8
  assert.ok(Number.isInteger(offset) && offset > 0)
  assert.deepEqual([...engine.HEAPF64.slice(offset, offset + 5)], [1, 240, 0, 0, 1])
}
