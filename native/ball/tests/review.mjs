// Packet-backed synthetic review, with variable sampling and a very large
// PTS epoch to catch loss of precision before differencing timestamps.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

export function convertReview(lens, launch, samples) {
  const dir = mkdtempSync(join(tmpdir(), 'ball-'))
  const pose = join(dir, 'pose.json'), review = join(dir, 'review.json')
  try {
    writeFileSync(pose, JSON.stringify({
      size: lens.slice(0, 2), vertical_fov_deg: lens[2], matrix_world_column_major: lens.slice(3)
    }))
    const observations = samples.map(([, ...row], i) => [100 + i, ...row]).filter(([f]) => f !== 103)
    const flight = {
      clock: 'real-time', position_m: launch.slice(0, 3), velocity_m_s: launch.slice(3, 6),
      spin_rad_s: launch.slice(6), launch_frame: 100, drag: .47, lift_slope: .60, observations
    }
    const epoch = 9007199254740993n
    const lines = ['frame,pts,time_base,cut_candidate', '99,0,1/240,0',
      ...samples.map(([t], i) => [100+i, epoch+BigInt(Math.round(t*240)), '1/240', 0].join(','))]
    function run(rows, record, status) {
      writeFileSync(review, JSON.stringify(record))
      const r = spawnSync('python3', ['native/ball/calibration/review.py', pose, review],
        { input: rows.join('\n'), encoding: 'utf8' })
      assert.equal(r.status, status, r.stderr)
      if (status) assert.equal(r.stdout, '')
      return r.stdout.trim().split(/\s+/).map(Number)
    }
    const result = run(lines, flight, 0)
    const expected = observations.map(([frame]) => samples[frame-100])
    assert.deepEqual(result, [...lens, ...launch, .47, .60, ...expected.flat()])
    const cut = [...lines]
    cut[5] = cut[5].replace(/,0$/, ',1')
    run(cut, flight, 2)
    run(lines.filter((_, i) => i !== 5), flight, 2)
    run(lines, { ...flight, clock: 'replay' }, 2)
    return result.join(' ')
  } finally {
    rmSync(dir, { recursive: true })
  }
}
