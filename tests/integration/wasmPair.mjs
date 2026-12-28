// Run with the SDK active: node tests/integration/wasmPair.mjs
// Damage only the outputs of an isolated build, never the developer's release.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, statSync, truncateSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'

const cwd = mkdtempSync(join(tmpdir(), 'studio-pair-'))
const glue = join(cwd, 'public/wasm/studio.mjs')
const binary = join(cwd, 'public/wasm/studio.wasm')
const build = () => execFileSync('npm', ['run', 'wasm'], { cwd, stdio: 'inherit' })
const modified = () => [glue, binary].map(path => statSync(path, { bigint: true }).mtimeNs)

try {
  for (const entry of ['package.json', 'CMakeLists.txt', 'cmake', 'native']) {
    cpSync(new URL('../../' + entry, import.meta.url), join(cwd, entry), { recursive: true })
  }
  build()
  const loader = readFileSync(glue)
  const bytes = readFileSync(binary)
  assert.ok(WebAssembly.validate(bytes))

  function recover() {
    build()
    assert.ok(readFileSync(binary).equals(bytes), 'binary differs from the clean link')
    assert.ok(readFileSync(glue).equals(loader), 'loader differs from the clean link')
  }

  truncateSync(binary, bytes.length - 1)
  assert.equal(WebAssembly.validate(readFileSync(binary)), false)
  recover()

  // A cache restore can preserve file size and even move the target clock ahead.
  function corrupt(path, original) {
    const damaged = Buffer.from(original)
    damaged[0] ^= 1
    writeFileSync(path, damaged)
  }
  corrupt(binary, bytes)
  recover()
  corrupt(glue, loader)
  const future = new Date(Date.now() + 60_000)
  utimesSync(glue, future, future)
  recover()

  truncateSync(binary, 0)
  recover()
  rmSync(binary)
  recover()
  rmSync(glue)
  recover()

  const before = modified()
  build()
  assert.deepEqual(modified(), before, 'unchanged outputs should not trigger a relink')
  const { default: init } = await import(pathToFileURL(glue))
  const engine = await init()
  assert.equal(engine._tt_hz(), 240)
  assert.equal(engine.HEAPF64[engine._tt_reset(0) / 8 + 2], 0)
} finally {
  rmSync(cwd, { recursive: true, force: true })
}
