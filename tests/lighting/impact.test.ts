import { Group, Mesh, Quaternion, ShaderMaterial, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { type Snapshot } from '../../src/contracts'
import { ballOcclusion } from '../../src/lighting/impact'

it('places near-field occlusion in the rotated frame of either paddle face', () => {
  const rig = new Group()
  const contacts = ballOcclusion(rig)
  const paddle = new Vector3(0.2, 0.9, -2.2)
  const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.8)
  const position = new Vector3()
  const state = { players: [{}, { paddle, rotation }], ball: { position } } as unknown as Snapshot
  const contact = rig.getObjectByName('Ball on rubber') as Mesh
  contact.geometry.computeBoundingSphere()
  expect(contact.geometry.boundingSphere!.radius).toBeLessThan(0.08)
  expect(contact.geometry.boundingSphere!.center.z).toBeCloseTo(0.006)
  const contactZone = (contact.material as ShaderMaterial).uniforms.contactZone.value
  for (const side of [-1, 1]) {
    position.set(0.02, -0.01, side * 0.026).applyQuaternion(rotation).add(paddle)
    contacts.frame(state)
    expect(contact.visible).toBe(true)
    const shadow = contact.localToWorld(new Vector3(contactZone.x, contactZone.y, 0.006))
    expect(shadow.distanceTo(position)).toBeCloseTo(0.02, 6)
    const initial = contactZone.w
    position.set(0.02, -0.01, side * 0.056).applyQuaternion(rotation).add(paddle)
    contacts.frame(state)
    expect(contactZone.w).toBeGreaterThan(0)
    expect(contactZone.w).toBeLessThan(initial * 0.5)
    position.set(0, 0, side * 0.14).applyQuaternion(rotation).add(paddle)
    contacts.frame(state)
    expect(contact.visible).toBe(false)
  }
  contacts.dispose()
})
