import { expect, it } from 'vitest'
import { LatheGeometry, Mesh, Vector2, Vector3 } from 'three'
import { bindGarment } from '../../src/cloth'

// The inward return and piping on a turned cuff are only millimetres
// apart. This is deliberately coarser around the arm than along the seam.
function cuff() {
  return new Mesh(new LatheGeometry([
    new Vector2(0.054, 0.003),
    new Vector2(0.065, 0),
    new Vector2(0.066, 0.001),
    new Vector2(0.066, 0.005),
    new Vector2(0.066, 0.006),
    new Vector2(0.069, 0.024),
    new Vector2(0.072, 0.069),
    new Vector2(0.075, 0.112),
    new Vector2(0.078, 0.164),
  ], 24))
}

it('preserves the turned trim profile without flattening broad panel folds', () => {
  const mesh = cuff()
  const source = mesh.geometry.getAttribute('position')
  const kit = bindGarment(mesh, 'jersey')
  const fit = mesh.geometry.getAttribute('position')
  let panel = 0
  for (let v = 0; v < source.count; v++) {
    const delta = new Vector3().fromBufferAttribute(source, v)
      .distanceTo(new Vector3().fromBufferAttribute(fit, v))
    if (v % 9 === 0) continue
    if (v % 9 < 5) expect(delta).toBeLessThan(1e-7)
    else panel = Math.max(panel, delta)
  }
  expect(panel).toBeGreaterThan(0.001)
  kit.dispose()
})
