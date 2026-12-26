import { Vector3, Texture } from 'three'
import { it, expect } from 'vitest'
import { createAthlete } from '../../src/characters'
import { bindGarment } from '../../src/cloth'
import { fitCollar } from '../../src/cloth/collar'
import { neckline } from './neckline'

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
  expect(turn(after)).toBeLessThan(0.7*turn(before))
  function ripple(attr: typeof after) {
    let energy = 0
    const correction = 2*Math.cos(2*Math.PI/n)
    for (let c = 0; c < n; c++) {
      const centre = point(22,c,attr)
      const neighbours = point(22,(c+n-1)%n,attr).add(point(22,c+1,attr))
      energy += (neighbours.x-correction*centre.x)**2 + (neighbours.z-correction*centre.z)**2
    }
    return Math.sqrt(energy/n)
  }
  expect(ripple(after)).toBeLessThan(0.16*ripple(before))
  expect(after.count).toBe(before.count)
  for (let row = 21; row <= 26; row++) {
    expect(point(row,0)).toEqual(point(row,n))
    for (let col = 0; col < n; col++) {
      const width = point(row,col).distanceTo(point(row-1,col))
      const cut = point(row,col,before).distanceTo(point(row-1,col,before))
      expect(Math.abs(width-cut)).toBeLessThan(2e-7)
    }
  }
  let strain = 0
  for (let row = 17; row < 20; row++) {
    for (let c = 0; c < n; c++) {
      const cut = point(row,c,before).distanceTo(point(row+1,c,before))
      const fit = point(row,c).distanceTo(point(row+1,c))
      strain = Math.max(strain, Math.abs(fit/cut-1))
    }
  }
  expect(strain).toBeLessThan(0.06)
  kit.dispose()
  expect(mesh.geometry).toBe(source)
  athlete.dispose()
})

it.each(['asymmetric','painted','custom-uv','morph'] as const)(
  'preserves a %s garment in the collar fitting pass', variant => {
    const athlete = createAthlete(0)
    const mesh = athlete.meshes.jersey
    const geometry = mesh.geometry.clone()
    const { position, uv } = geometry.attributes
    if (variant === 'asymmetric') {
      for (let row = 20; row <= 26; row++) {
        const v = row*25+3
        position.setX(v,position.getX(v)+0.008)
      }
    }
    if (variant === 'painted') mesh.material.map = new Texture()
    if (variant === 'custom-uv') {
      for (let c = 0; c <= 24; c++) uv.setY(21*25+c,0.81)
    }
    if (variant === 'morph') geometry.morphAttributes.position = [position.clone()]
    const source = position.array.slice()
    fitCollar(mesh, geometry)
    expect(position.array).toEqual(source)
    mesh.material.map?.dispose()
    geometry.dispose()
    athlete.dispose()
  },
)

it.each(['match','compact'] as const)('checks %s piping midpoints as the body changes detail', detail => {
  const actor = createAthlete(0,detail)
  const { jersey, skin } = actor.meshes
  const kit = bindGarment(jersey,'jersey')
  const binding = neckline(jersey,skin)
  for (let i = 0; i < 8; i++) {
    if (i === 4) actor.setDetail(detail === 'match' ? 'compact' : 'match')
    actor.bones.chest.rotation.set(0.25,0.3*Math.sin(i),0)
    actor.bones.neck.rotation.set(-0.23,0.38*Math.cos(i),0.07)
    actor.root.updateMatrixWorld(true)
    kit.update(1/60)
    binding.sample()
  }
  const report = binding.report()
  expect(report.missed).toBe(0)
  expect(report.inside).toBe(0)
  expect(report.minimumMm).toBeGreaterThan(4)
  expect(report.checked).toBe(8 * 4 * (detail === 'match' ? 24 : 16))
  kit.dispose()
  actor.dispose()
})

it.each(['row','stitch'] as const)('rejects an out-of-tolerance inner collar %s', variant => {
  const actor = createAthlete(0)
  const mesh = actor.meshes.jersey
  const geometry = mesh.geometry.clone()
  const p = geometry.getAttribute('position')
  for (let c = 0; c <= 24; c++) {
    if (variant === 'stitch' && c !== 2) continue
    const v = 23*25+c
    p.setY(v,p.getY(v)+0.00011)
  }
  const source = p.array.slice()
  fitCollar(mesh, geometry)
  expect(p.array.every((value,i) => value === source[i])).toBe(true)
  geometry.dispose()
  actor.dispose()
})
