import { Vector3 } from 'three'
import { it, expect } from 'vitest'
import { createAthlete } from '../../src/characters'
import { bindGarment } from '../../src/cloth'
import { waistband } from './band'

it.each(['painted', 'morph', 'incomplete', 'articulated'] as const)(
  'keeps original weights for custom waistband variant %s', variant => {
    const actor = createAthlete(0)
    const { jersey, shorts } = actor.meshes
    const source = jersey.geometry
    const { skinWeight, position } = source.attributes
    if (variant === 'painted') skinWeight.setXY(23,0.55,0.45)
    if (variant === 'morph') source.morphAttributes.position = [position.clone()]
    if (variant === 'incomplete') source.deleteAttribute('uv')
    if (variant === 'articulated') shorts.geometry.attributes.skinWeight.setXY(5*25+2,0.95,0.05)
    const expected = skinWeight.array.slice()
    const kit = bindGarment(jersey,'jersey')
    const actual = jersey.geometry.attributes.skinWeight.array
    expect(actual.every((w,i) => w === expected[i])).toBe(true)
    kit.dispose()
    expect(jersey.geometry).toBe(source)
    actor.dispose()
  },
)

it.each(['match','compact'] as const)('covers the posed %s waistband through a lean, twist and plant', detail => {
  const actor = createAthlete(0,detail)
  const { jersey, shorts } = actor.meshes
  const source = jersey.geometry
  const authored = source.attributes.skinWeight.array.slice()
  const upper = bindGarment(jersey,'jersey')
  const lower = bindGarment(shorts,'shorts')
  const audit = waistband(jersey, shorts)
  let t = 0
  for (let i = 0; i < 50; i++) {
    const dt = i%4 === 1 ? 1/15 : 1/60
    t += dt
    actor.root.position.x = 0.14*Math.sin(t*7)
    actor.bones.spine.rotation.set(-0.34-0.19*Math.cos(9*t), 0.32*Math.sin(t*4), 0.18*Math.sin(t*8))
    actor.root.updateMatrixWorld(true)
    upper.update(dt)
    lower.update(dt)
    audit.sample()
  }
  const { top, middle, lower: band } = audit.report()
  expect(top.checked).toBe(100*(detail === 'match' ? 24 : 16))
  expect(top.minimumMm).toBeGreaterThan(1)
  expect(middle.checked + middle.missed).toBe(top.checked)
  expect(middle.minimumMm).toBeGreaterThan(1)
  expect(band.minimumMm).toBeGreaterThan(1)
  expect(source.attributes.skinWeight.array).toEqual(authored)
  upper.dispose()
  lower.dispose()
  expect(jersey.geometry).toBe(source)
  actor.dispose()
})

it.each(['match','compact'] as const)('bounds %s vertical waist strain on a deep planted turn', detail => {
  const actor = createAthlete(0,detail)
  const { jersey } = actor.meshes
  const upper = bindGarment(jersey,'jersey')
  const p = jersey.geometry.getAttribute('position')
  const stride = detail === 'match' ? 25 : 17
  const a = new Vector3(), b = new Vector3()
  const lengths = Array.from({length: stride*9}, (_,i) =>
    a.fromBufferAttribute(p,i).distanceTo(b.fromBufferAttribute(p,i+stride)))
  let maximum = 0
  for (let i = 0; i < 40; i++) {
    const t = i/30
    actor.bones.spine.rotation.set(-0.34-0.19*Math.cos(9*t),0.32*Math.sin(t*4),0.18*Math.sin(t*8))
    actor.root.updateMatrixWorld(true)
    // Isolate skinning from the inertia already checked above.
    for (let j = 2*stride; j < lengths.length; j++) {
      const length = jersey.getVertexPosition(j,a).distanceTo(jersey.getVertexPosition(j+stride,b))
      maximum = Math.max(maximum,Math.abs(length/lengths[j]-1))
    }
  }
  expect(maximum).toBeLessThan(0.45)
  upper.dispose()
  actor.dispose()
})
