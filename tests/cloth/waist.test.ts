import { it, expect } from 'vitest'
import { createAthlete } from '../../src/characters'
import { bindGarment } from '../../src/cloth'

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
