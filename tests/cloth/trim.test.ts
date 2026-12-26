import { expect, it } from 'vitest'
import { BufferGeometry, Float32BufferAttribute, LatheGeometry, Mesh, Vector2, Vector3 } from 'three'
import { bindGarment } from '../../src/cloth'
import { auditSurface } from './surface'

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

it.each(['full','distant'] as const)('keeps narrow piping together under %s reversal loads', quality => {
  const mesh = cuff()
  const kit = bindGarment(mesh, 'jersey')
  const fit = mesh.geometry.getAttribute('position').clone()
  const p = mesh.geometry.getAttribute('position')
  const d = new Vector3(), ref = new Vector3(), origin = new Vector3()
  let separations = 0, peak = 0
  for (let i = 0; i < 160; i++) {
    mesh.position.x = 0.16*Math.sin(i*0.21)
    mesh.rotation.x = -1 + 0.74*Math.sin(i*0.15)
    kit.update(1/60, quality)
    for (let v = 0; v < p.count; v += 9) {
      ref.fromBufferAttribute(p,v+1).sub(origin.fromBufferAttribute(fit,v+1))
      peak = Math.max(peak, ref.length())
      for (let j = 0; j <= 4; j++) {
        d.fromBufferAttribute(p,v+j).sub(origin.fromBufferAttribute(fit,v+j))
        if (ref.distanceTo(d) > 0.000001) separations++
      }
    }
  }
  expect(peak).toBeGreaterThan(0.005)
  expect(separations).toBe(0)
  kit.dispose()
})

it('detects reversed winding and collapsed triangles separately after deformation', () => {
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([
    0,0,0, 1,0,0, 0,1,0,
    0,0,0, 1,0,0, 0,1,0,
  ], 3))
  const audit = auditSurface(new Mesh(geometry))
  audit.sample()
  expect(audit.report()).toMatchObject({ checked: 2, reversed: 0, collapsed: 0 })
  geometry.getAttribute('position').setY(2, -1)
  geometry.getAttribute('position').setY(5, 0.02)
  audit.sample()
  expect(audit.report()).toMatchObject({ checked: 4, reversed: 1, collapsed: 1 })
})

it('retains a curved six-millimetre hem without pinning the jersey', () => {
  const mesh = new Mesh(new LatheGeometry([
    new Vector2(0.158, 0), new Vector2(0.159, 0.006),
    new Vector2(0.15, 0.035), new Vector2(0.142, 0.11),
    new Vector2(0.16, 0.24), new Vector2(0.17, 0.41),
  ], 24))
  const kit = bindGarment(mesh, 'jersey')
  const p = mesh.geometry.getAttribute('position')
  const fit = p.clone()
  let slip = 0, peak = 0
  for (let i = 0; i < 90; i++) {
    mesh.position.x = 0.14*Math.sin(7*i/60)
    kit.update(1/60, 'full')
    for (let j = 0; j < p.count; j += 6) {
      const at = (v: number) => new Vector3().fromBufferAttribute(p, v)
        .sub(new Vector3().fromBufferAttribute(fit, v))
      slip = Math.max(slip, at(j).distanceTo(at(j+1)))
      peak = Math.max(peak, at(j).length())
    }
  }
  expect(peak).toBeGreaterThan(0.004)
  expect(slip).toBeLessThan(1e-6)
  kit.dispose()
})

it('does not weld distinct points in the same spatial bucket', () => {
  const a = [0.009115,0.13158,0]
  const b = [0.019024,0.105285,0]
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute([
    ...a,...b,0.02,0.15,0,
    ...b,...a,0,0.07,0,
  ], 3))
  const kit = bindGarment(new Mesh(geometry), 'sleeve')
  expect(kit.particles).toBe(4)
  kit.dispose()
})
