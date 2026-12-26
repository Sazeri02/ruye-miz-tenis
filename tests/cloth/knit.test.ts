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
