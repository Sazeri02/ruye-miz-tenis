import { describe, expect, it } from 'vitest'
import { CylinderGeometry, Mesh, Vector3 } from 'three'
import { bindGarment, clothQuality } from '../../src/cloth'
import { rally } from './fixture'

const positions = (mesh: Mesh) => mesh.geometry.getAttribute('position')
function displacement(mesh: Mesh, rest: ArrayLike<number>, i: number) {
  return new Vector3().fromBufferAttribute(positions(mesh), i)
    .sub(new Vector3().fromArray(rest, i*3)).multiply(mesh.scale)
}

describe('apparel', () => {
  it('responds to root acceleration with lag and keeps the collar pinned', () => {
    const { shirt, root, frame } = rally()
    const rest = positions(shirt).array.slice()
    frame(1/60)
    root.position.x += 0.004
    frame(1/60)
    expect(displacement(shirt, rest, 12*25).x).toBeLessThan(-0.001)
    expect(displacement(shirt, rest, 0).length()).toBe(0)
    for (let i = 0; i < 90; i++) frame(1/60)
    expect(positions(shirt).array).toEqual(rest)
  })

  it('transfers a rotation about the shoulder to the sleeve without a root translation', () => {
    const { arm, sleeve, frame } = rally()
    const rest = positions(sleeve).array.slice()
    frame(1/60)
    arm.rotation.x = 0.1
    frame(1/60)
    expect(displacement(sleeve, rest, 6*17).z).toBeGreaterThan(0.001)
  })

  it.each([360, 1280])('bounds travel and inward excursions during a rally at width %i', width => {
    const { module, shirt, drive } = rally()
    module.resize!(width, 720, 1)
    const rest = positions(shirt).array.slice()
    const normals = shirt.geometry.getAttribute('normal').array.slice()
    let peak = 0, inward = 0, seam = 0
    for (let f = 1; f <= 360; f++) {
      drive(f/60, 1/60)
      for (let i = 0; i < positions(shirt).count; i++) {
        const delta = displacement(shirt, rest, i)
        const normal = new Vector3().fromArray(normals, 3*i).divide(shirt.scale).normalize()
        peak = Math.max(peak, delta.length())
        inward = Math.max(inward, -delta.dot(normal))
        if (i % 25 === 0) seam = Math.max(seam, delta.distanceTo(displacement(shirt, rest, i+24)))
      }
    }
    expect(peak).toBeGreaterThan(0.005)
    expect(peak).toBeLessThan(0.03301)
    expect(inward).toBeLessThan(0.009)
    expect(seam).toBeLessThan(0.000001)
  })

  it('restores shared geometry and keeps the render mesh finite across interruptions', () => {
    const source = new CylinderGeometry(0.1, 0.08, 0.3, 20, 8, true).toNonIndexed()
    const mesh = new Mesh(source)
    const binding = bindGarment(mesh, 'shorts')
    expect(binding.particles).toBe(20*9)
    expect(mesh.geometry).not.toBe(source)
    const fit = positions(mesh).array.slice()
    expect(fit).not.toEqual(source.getAttribute('position').array)
    for (const dt of [1/30, 0, 1/144, 0.08, 1/20, -1, NaN, Infinity, 2]) {
      mesh.rotation.y += 0.31
      binding.update(dt)
      expect(positions(mesh).array.every(Number.isFinite)).toBe(true)
    }
    mesh.position.x = 3
    binding.update(1/60)
    expect(positions(mesh).array).toEqual(fit)
    binding.dispose()
    binding.dispose()
    expect(mesh.geometry).toBe(source)
  })
})

it('preserves area-weighted normals across the contoured shirt and both sleeves', () => {
  const { shirt, sleeve, drive } = rally(undefined, true)
  for (let f = 0; f < 20; f++) drive(f/60, 1/60)
  for (const mesh of [shirt, sleeve]) {
    const normals = mesh.geometry.getAttribute('normal')
    const ref = mesh.geometry.clone()
    ref.computeVertexNormals()
    const expected = ref.getAttribute('normal')
    let minAgreement = 1
    for (let i = 0; i < normals.count; i++) {
      // CylinderGeometry splits the meridian. Three averages only one side
      // there, while the cloth model averages across the physical seam.
      const stride = mesh === shirt ? 45 : 25
      const n = new Vector3().fromBufferAttribute(normals, i)
      if (mesh === sleeve && i < stride) {
        // All copies of the rounded shoulder pole share one outward normal.
        expect(n.y).toBeGreaterThan(0.99)
        continue
      }
      if (i % stride === 0 || i % stride === stride-1) continue
      minAgreement = Math.min(minAgreement, n.dot(new Vector3().fromBufferAttribute(expected, i)))
    }
    expect(minAgreement).toBeGreaterThan(0.99999)
  }
})

it('retains motion impulses arriving between 120 Hz solver steps', () => {
  const a = rally()
  const b = rally()
  const dt = 1/240
  for (const rig of [a,b]) {
    rig.frame(dt)
    rig.frame(dt)
  }
  // Same velocity change at opposite ends of a two-sample solver interval.
  // Sampling only the final acceleration would discard the first impulse.
  a.root.position.x += 20*dt*dt
  a.frame(dt)
  b.frame(dt)
  a.root.position.x += 20*dt*dt
  b.root.position.x += 20*dt*dt
  a.frame(dt)
  b.frame(dt)
  const hem = 12*25
  const dxA = positions(a.shirt).getX(hem)
  const dxB = positions(b.shirt).getX(hem)
  expect(dxA).toBeCloseTo(dxB, 6)
})

it('keeps detail stable near camera thresholds and limits travel through cuts', () => {
  expect(clothQuality(110, 'distant')).toBe('distant')
  expect(clothQuality(110, 'reduced')).toBe('reduced')
  expect(clothQuality(210, 'reduced')).toBe('reduced')
  expect(clothQuality(210, 'full')).toBe('full')
  const mesh = new Mesh(new CylinderGeometry(0.16, 0.14, 0.5, 24, 12, true))
  const kit = bindGarment(mesh, 'jersey')
  const fit = positions(mesh).array.slice()
  let jump = 0, peak = 0
  const last = new Vector3()
  for (let i = 0; i < 480; i++) {
    mesh.position.x = 0.12*Math.sin(i*7/144)
    kit.update(1/144, i%81 < 40 ? 'full' : 'distant')
    const now = displacement(mesh, fit, 300)
    peak = Math.max(peak, now.length())
    jump = Math.max(jump, now.distanceTo(last))
    last.copy(now)
  }
  expect(peak).toBeGreaterThan(0.003)
  expect(peak).toBeLessThan(0.03301)
  expect(jump).toBeLessThan(0.005)
  kit.dispose()
})

it.each([25, 60, 144])('recovers after a four-stroke sequence at %i Hz', hz => {
  // Approximate exchange windows from a 25 fps sideline sample. Angles
  // and translations here are stress-test inputs, not recovered 3D poses.
  const windows = [0.52, 1.2, 1.64, 2.08]
  const { root, arm, frame, shirt } = rally()
  const fit = positions(shirt).array.slice()
  let peak = 0, recovery = 0
  for (let k = 0; k <= Math.ceil(3.2*hz); k++) {
    const t = k/hz
    let turn = 0, plant = 0
    for (let i = 0; i < windows.length; i++) {
      const u = (t - windows[i]) / 0.22
      if (Math.abs(u) >= 1) continue
      const side = i%2 ? 1 : -1
      const pulse = (1-u*u)**3
      turn += pulse * side
      plant += pulse
    }
    root.position.set(0.15*turn, -0.055*plant, 0.03*plant)
    shirt.rotation.set(0.22*plant, 0.52*turn, 0)
    arm.rotation.x = -1.2*plant
    frame(1/hz)
    const d = displacement(shirt, fit, 300).length()
    peak = Math.max(d, peak)
    if (t > 3) recovery = Math.max(d, recovery)
  }
  expect(peak).toBeGreaterThan(0.008)
  expect(peak).toBeLessThan(0.03301)
  expect(recovery).toBeLessThan(0.001)
})

it.each(['full', 'distant'] as const)('damps direction changes with %s detail', quality => {
  const mesh = new Mesh(new CylinderGeometry(0.17, 0.16, 0.55, 24, 12, true))
  const kit = bindGarment(mesh, 'jersey')
  const fit = positions(mesh).array.slice()
  const last = fit.slice()
  let jump = 0, peak = 0
  for (let f = 0; f < 100; f++) {
    mesh.position.set(0.14*Math.sin(f*0.42), 0.03*Math.cos(f*0.4), 0)
    mesh.rotation.y = 0.7*Math.cos(f*0.24)
    kit.update(1/60, quality)
    const current = positions(mesh).array
    for (let i = 0; i < current.length; i += 3) {
      const dx = current[i] - last[i], dy = current[i+1] - last[i+1], dz = current[i+2] - last[i+2]
      jump = Math.max(jump, Math.hypot(dx, dy, dz))
      peak = Math.max(peak, displacement(mesh, fit, i/3).length())
    }
    last.set(current)
  }
  expect(jump).toBeLessThan(0.01301)
  expect(peak).toBeLessThan(0.032)
  expect(peak).toBeGreaterThan(0.018)
  kit.dispose()
})

it('avoids all initial idle buffer uploads and wakes on acceleration', () => {
  const { root, shirt, frame } = rally()
  const attr = shirt.geometry.getAttribute('position')
  const revision = () => 'version' in attr ? attr.version : attr.data.version
  const start = revision()
  for (let i = 0; i < 90; i++) frame(1/60)
  expect(revision()).toBe(start)
  root.position.x += 0.004
  frame(1/60)
  expect(revision()).toBe(start + 1)
})
