import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { Gait } from '../../src/audio/gait'

const source = 'native/biomech/src/locomotion.cpp'

// Optional cross-department oracle. Use the host C++ compiler only when
// explicitly enabled, keeping frontend-only jobs independent of native code.
it.runIf(process.env.AUDIO_NATIVE === '1')('agrees with the native contact ticks', () => {
  expect(existsSync(source), 'Requires the locomotion department').toBe(true)
  const folder = mkdtempSync(join(tmpdir(), 'audio-gait-'))
  try {
    const executable = join(folder, 'support')
    execFileSync(process.env.CXX ?? 'c++', [
      '-std=c++17', '-Inative', 'tests/audio/locomotion-check.cpp', source, '-o', executable,
    ])
    const rows = execFileSync(executable, { encoding: 'utf8' }).trim().split('\n')
    const expected: string[] = []
    const observed: string[] = []
    let gait = new Gait()
    for (const row of rows) {
      const [split, scenario, tick, x, z, event, side, lateral] = row.split(',').map(Number)
      if (tick === 0) gait = new Gait()
      if (split && tick % 240 === 0) gait.split(tick)
      const sound = gait.observe(tick, { x, y: 0, z }, true)
      const id = [side, split, scenario, tick].join('/')
      if (event === 1 && sound) {
        expect(Math.sign(sound.lateral), id).toEqual(Math.sign(lateral))
        expect(Math.abs(sound.lateral - lateral), id).toBeLessThan(0.006)
      }
      if (event) expected.push(id + '/' + event)
      if (sound) observed.push(id + '/' + (sound.plant ? 2 : 1))
    }
    expect(expected.length).toBeGreaterThan(180)
    expect(observed).toEqual(expected)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}, 15000)
