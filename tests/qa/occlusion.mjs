import assert from 'node:assert/strict'
import { frameCheck, motionFloor } from './frame.cjs'

// Largest absolute change in any RGB channel, as in the playfield gate.
function delta(a, b, i) {
  return Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]))
}

// Each screenshot is at 1 CSS pixel per pixel. Round fractional DOM bounds
// outward and use the paired images to exclude transparent corners.
function masks(controls, width, height) {
  assert.ok(controls.length > 0 && controls.length <= 255, 'invalid number of touch controls')
  assert.equal(new Set(controls.map(c => c.name)).size, controls.length, 'duplicate control')
  const owner = new Uint8Array(width * height)
  const boxes = controls.map(({ name, left, top, right, bottom }, index) => {
    const x0 = Math.floor(left), x1 = Math.ceil(right)
    const y0 = Math.floor(top), y1 = Math.ceil(bottom)
    assert.ok(name && x0 >= 0 && y0 >= 0 && x1 <= width && y1 <= height && x0 < x1 && y0 < y1,
      'invalid touch bounds for ' + name)
    for (let y = y0; y < y1; ++y) {
      for (let x = x0; x < x1; ++x) {
        const p = y * width + x
        if (owner[p]) assert.fail('overlapping touch bounds for ' + name)
        owner[p] = index + 1
      }
    }
    return { name, area: (x1 - x0) * (y1 - y0) }
  })
  return { owner, boxes }
}

export function touchCheck(controls, { width, height }) {
  const { owner, boxes } = masks(controls, width, height)
  const intervals = []
  const blocked = new Set()
  const original = frameCheck(), isolated = frameCheck()
  let previous
  function add(sample) {
    const { tick, presented, view, court } = sample
    assert.equal(tick, (previous?.tick ?? 0) + 12, 'expected a 50 ms step at 240 Hz')
    assert.equal(presented, tick, 'stale presentation at tick ' + tick)
    for (const frame of [view, court]) {
      assert.ok(frame.width === width && frame.height === height && frame.data.length === width * height * 4,
        'mismatched screenshot at tick ' + tick)
    }
    const stats = boxes.map(box => ({ ...box, covered: 0, moving: 0, suppressed: 0 }))
    for (let p = 0; p < owner.length; ++p) {
      const i = 4 * p
      const changed = delta(view.data, court.data, i) >= motionFloor
      if (!owner[p]) {
        if (changed) assert.fail('pair differs outside controls at tick ' + tick)
        continue
      }
      const box = stats[owner[p] - 1]
      if (changed) box.covered++
      // Use twice the motion floor to avoid counting marginal changes
      // that dip just below threshold when the controls are visible.
      if (!previous || delta(previous.court.data, court.data, i) < 2 * motionFloor) continue
      box.moving++
      if (delta(previous.view.data, view.data, i) < motionFloor) box.suppressed++
    }
    const losses = []
    for (const { name, area, covered, moving, suppressed } of stats) {
      assert.ok(covered, 'no visible difference for ' + name + ' at tick ' + tick)
      // Ignore a single outlier or a thin moving edge. Require repeated
      // loss under the same control for two adjacent sample intervals.
      if (suppressed >= .05 * area && suppressed >= .5 * moving) {
        losses.push(name)
        if (intervals.at(-1)?.losses.includes(name)) blocked.add(name)
      }
    }
    if (previous) intervals.push({ from: previous.tick, to: tick, losses, stats })
    original.add(view)
    isolated.add(court)
    previous = sample
  }
  return {
    add,
    result: () => ({ view: original.result(), court: isolated.result(), intervals, blocked: [...blocked] }),
  }
}
