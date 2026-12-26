import { Vector3 } from 'three'
import { it, expect } from 'vitest'
import { createAthlete } from '../../src/characters'
import { bindGarment } from '../../src/cloth'

it.each(['match','compact'] as const)('softens the front %s neckline without separating layers', detail => {
  const athlete = createAthlete(0, detail)
  const mesh = athlete.meshes.jersey
  const source = mesh.geometry
  const kit = bindGarment(mesh, 'jersey')
  const n = detail === 'match' ? 24 : 16
  const before = source.getAttribute('position')
  const after = mesh.geometry.getAttribute('position')
  const point = (row: number, col: number, attr = after) =>
    new Vector3().fromBufferAttribute(attr, row*(n+1)+col)
  const turn = (attr: typeof before) =>
    point(22,0,attr).sub(point(22,n-1,attr)).angleTo(point(22,1,attr).sub(point(22,0,attr)))
  expect(turn(after)).toBeLessThan(0.86*turn(before))
  expect(after.count).toBe(before.count)
  for (let row = 21; row <= 26; row++) {
    expect(point(row,0)).toEqual(point(row,n))
    for (let col = 0; col < n; col++) {
      const width = point(row,col).distanceTo(point(row-1,col))
      const cut = point(row,col,before).distanceTo(point(row-1,col,before))
      expect(Math.abs(width-cut)).toBeLessThan(2e-7)
    }
  }
  kit.dispose()
  expect(mesh.geometry).toBe(source)
  athlete.dispose()
})
