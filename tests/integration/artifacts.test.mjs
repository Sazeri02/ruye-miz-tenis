import { expect, test } from 'vitest'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { verifyArtifacts } from './artifacts.mjs'

test('an outdated or corrupt engine fails before module execution', async () => {
  const root = mkdtempSync(join(tmpdir(), 'court-build-'))
  try {
    for (const dir of ['dist', 'public']) {
      const target = join(root, dir, 'wasm')
      mkdirSync(target, { recursive: true })
      writeFileSync(join(target, 'studio.mjs'), 'throw Error("unexpected execution")')
      writeFileSync(join(target, 'studio.wasm'), dir)
    }
    await expect(verifyArtifacts(root)).rejects.toThrow('Stale dist/wasm/studio.wasm')
    writeFileSync(join(root, 'dist/wasm/studio.wasm'), 'public')
    await expect(verifyArtifacts(root)).rejects.toThrow('Invalid WASM')
    writeFileSync(join(root, 'dist/wasm/studio.mjs'), 'outdated')
    await expect(verifyArtifacts(root)).rejects.toThrow('Stale dist/wasm/studio.mjs')
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
