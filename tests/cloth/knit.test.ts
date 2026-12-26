import { expect, it } from 'vitest'
import {
  CylinderGeometry, Mesh, MeshStandardMaterial, RepeatWrapping, Texture,
} from 'three'
import { bindGarment } from '../../src/cloth'

function panel() {
  const g = new CylinderGeometry(0.13, 0.13, 0.4, 16, 4, true)
  const p = g.getAttribute('position'), uv = g.getAttribute('uv')
  const rows = [0, 0.003, 0.042, 0.09, 0.2]
  for (let i = 0; i < p.count; i++) {
    p.setY(i, rows[Math.floor(i/17)])
    uv.setY(i, Math.floor(i/17)/4)
  }
  const map = new Texture()
  map.name = 'textile/albedo'
  map.wrapS = map.wrapT = RepeatWrapping
  map.repeat.set(20, 16)
  return new Mesh(g, new MeshStandardMaterial({ map, vertexColors: true }))
}

it('spaces courses by physical distance and preserves the shared source', () => {
  const m = panel()
  m.scale.y = 1.5
  const source = m.geometry
  const kit = bindGarment(m, 'jersey')
  const uv = m.geometry.getAttribute('uv')
  for (let row = 1; row <= 4; row++) {
    const j = row*17
    const height = source.getAttribute('position').getY(j)*m.scale.y
    expect(uv.getY(j)*16*0.042).toBeCloseTo(height, 6)
    expect(uv.getY(j)).toBe(uv.getY(j+16))
    expect(source.getAttribute('uv').getY(j)).toBe(row/4)
  }
  expect(m.material.map!.repeat.toArray()).toEqual([20,16])
  kit.dispose()
  expect(m.geometry).toBe(source)
})

it('retains authored UVs for other albedo maps', () => {
  const m = panel()
  m.material.map!.name = 'squad paint'
  const original = m.geometry.getAttribute('uv').array.slice()
  const kit = bindGarment(m, 'jersey')
  expect(m.geometry.getAttribute('uv').array).toEqual(original)
  kit.dispose()
})

it('fits an integer number of repeats around each sewn circumference', () => {
  for (const scale of [0.42, 1, 1.4]) {
    const m = panel()
    m.scale.set(scale, 1, scale)
    const kit = bindGarment(m, 'sleeve')
    const uv = m.geometry.getAttribute('uv')
    const circumference = 32 * 0.13 * scale * Math.sin(Math.PI/16)
    for (let i = 0; i < uv.count; i += 17) {
      const turns = (uv.getX(i+16) - uv.getX(i)) * m.material.map!.repeat.x
      expect(turns).toBeCloseTo(Math.round(circumference/0.042), 5)
      expect(Math.abs(turns*0.042-circumference)).toBeLessThanOrEqual(0.021)
    }
    kit.dispose()
  }
})

it('keeps columns straight and evenly spaced on an elliptical torso', () => {
  const m = panel()
  m.scale.z = 0.58
  const kit = bindGarment(m, 'jersey')
  const uv = m.geometry.getAttribute('uv')
  const p = m.geometry.getAttribute('position')
  const spacing = []
  for (let i = 0; i < 16; i++) {
    const arc = Math.hypot(p.getX(i+1)-p.getX(i), (p.getZ(i+1)-p.getZ(i))*m.scale.z)
    spacing.push(arc / (uv.getX(i+1)-uv.getX(i)))
    expect(uv.getX(i)).toBe(uv.getX(i+4*17))
  }
  expect(Math.max(...spacing)/Math.min(...spacing)).toBeLessThan(1.00001)
  kit.dispose()
})

it.each(['open', 'custom-U', 'custom-V'])('preserves an authored %s panel on the same knit', variant => {
  const m = panel()
  const { position, uv } = m.geometry.attributes
  if (variant === 'open') position.setX(33, 0.04)
  if (variant === 'custom-U') for (let j = 1; j < uv.count; j += 17) uv.setX(j, 0.08)
  if (variant === 'custom-V') for (let j = 17; j < 34; j++) uv.setY(j, 0.1)
  const saved = uv.array.slice()
  const kit = bindGarment(m, 'jersey')
  expect(m.geometry.getAttribute('uv').array).toEqual(saved)
  kit.dispose()
})
