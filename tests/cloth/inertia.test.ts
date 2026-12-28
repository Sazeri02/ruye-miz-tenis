import { CylinderGeometry, Mesh, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { bindGarment } from '../../src/cloth'

const n = 32, rows = 12, dt = 1/120

function panel(kind: 'jersey' | 'shorts') {
  const mesh = new Mesh(new CylinderGeometry(0.14,0.14,0.44,n,rows,true))
  const kit = bindGarment(mesh,kind)
  const p = mesh.geometry.attributes.position
  const fit = p.clone()
  const a = new Vector3(), b = new Vector3()
  function lag() {
    const mean = new Vector3()
    for (let i = 0; i < n; i++) {
      const v = rows*(n+1)+i
      mean.add(a.fromBufferAttribute(p,v).sub(b.fromBufferAttribute(fit,v)))
    }
    return mean.divideScalar(n)
  }
  return { mesh, kit, lag, fit }
}

it.each(['jersey','shorts'] as const)('preserves the direction of sharp diagonal impulses in the %s', kind => {
  const { mesh, kit, lag } = panel(kind)
  kit.update(dt)
  const pulse = new Vector3(102,0,-42)
  mesh.position.addScaledVector(pulse,dt*dt)
  kit.update(dt)
  const response = lag()
  expect(response.angleTo(pulse.negate())).toBeLessThan(0.02)
  expect(response.length()).toBeGreaterThan(0.003)
  expect(response.length()).toBeLessThan(0.0034)
  kit.dispose()
})

it.each(['full','distant'] as const)('carries a pending impulse across a switch to %s detail', end => {
  function run(start: 'full' | 'distant') {
    const { mesh, kit, lag } = panel('jersey')
    // Finish a full interval at rest. Start the next one with one pulse,
    // then coast at constant velocity until the first solve at the new rate.
    const frame = 1/240
    for (let i = 0; i < 4; i++) kit.update(frame,start)
    const p = mesh.geometry.attributes.position
    const version = () => 'version' in p ? p.version : p.data.version
    const initial = version()
    for (let i = 0; i < 4 && version() === initial; i++) {
      mesh.position.x += 18*frame*frame
      kit.update(frame,i ? end : start)
    }
    expect(version()).toBe(initial+1)
    const travel = lag().length()
    kit.dispose()
    return travel
  }
  const steady = run(end), switched = run(end === 'full' ? 'distant' : 'full')
  expect(steady).toBeGreaterThan(0.0005)
  expect(Math.abs(switched-steady)).toBeLessThan(1e-6)
})

it.each([
  ['jersey','full'], ['jersey','distant'], ['shorts','full'], ['shorts','distant'],
] as const)('settles the %s after a sharp stop at %s detail', (kind,quality) => {
  const { mesh, kit, lag, fit } = panel(kind)
  const p = mesh.geometry.attributes.position
  const a = new Vector3(), b = new Vector3()
  let peak = 0, rebound = 0, residual = 0
  // Synthetic 23 cm sidestep in 280 ms. Measure the centre of the hem
  // for rebound, but require every hem point to settle.
  for (let i = 0; i <= 120; i++) {
    const t = i*dt
    const u = Math.min(1,Math.max(0,(t-0.1)/0.28))
    mesh.position.x = 0.23*u*u*(3-2*u)
    kit.update(dt,quality)
    if (t > 0.38) rebound = Math.max(rebound,-lag().x)
    for (let col = 0; col < n; col++) {
      const v = rows*(n+1)+col
      const travel = a.fromBufferAttribute(p,v).distanceTo(b.fromBufferAttribute(fit,v))
      peak = Math.max(peak,travel)
      if (t > 0.38+0.28) residual = Math.max(residual,travel)
    }
  }
  expect(peak).toBeGreaterThan(kind === 'jersey' ? 0.02 : 0.014)
  expect(rebound).toBeLessThan(0.16*peak)
  expect(residual).toBeLessThan(0.0005)
  kit.dispose()
})
