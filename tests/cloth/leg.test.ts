import { Vector3 } from 'three'
import { expect, it } from 'vitest'
import { createAthlete } from '../../src/characters'
import { bindGarment } from '../../src/cloth'
import { legClearance } from './leg'
import { auditSurface } from './surface'

it.each([
  ['match','match'],['compact','compact'],['match','compact'],['compact','match'],
] as const)('keeps %s leg openings clear against %s skin during a wide plant', (detail,body) => {
  const actor = createAthlete(0,detail)
  const { shorts } = actor.meshes
  const stride = detail === 'match' ? 25 : 17
  const audit = auditSurface(shorts)
  const kit = bindGarment(shorts,'shorts')
  actor.setDetail(body)
  const scans = (['left','right'] as const).map(side => legClearance(actor.meshes.skin,shorts,side))
  for (let i = 0; i < 180; i++) {
    const t = i/60
    actor.root.position.set(0.16*Math.sin(10*t),0.06*Math.cos(15*t),0.08*Math.sin(13*t))
    actor.bones.leftUpperLeg.rotation.set(-0.62+0.36*Math.sin(9*t),0.24*Math.cos(7*t),0.35)
    actor.bones.rightUpperLeg.rotation.set(-0.62-0.36*Math.sin(9*t),-0.24*Math.cos(7*t),-0.32)
    actor.root.updateMatrixWorld(true)
    kit.update(1/60,detail === 'match' ? 'full' : 'distant')
    audit.sample()
    for (const scan of scans) scan.sample()
  }
  for (const { report } of scans) {
    expect(report.checked).toBe(180*4*2*(stride-1))
    expect(report.minimumMm).toBeGreaterThan(1)
  }
  expect(audit.report()).toMatchObject({ reversed: 0, collapsed: 0 })
  kit.dispose()
  actor.dispose()
})

it.each(['match','compact'] as const)('gathers only the flexed %s thigh and follows the hip frame', detail => {
  const actor = createAthlete(0,detail)
  const stride = detail === 'match' ? 25 : 17
  const { shorts } = actor.meshes
  const kit = bindGarment(shorts,'shorts')
  const p = shorts.geometry.attributes.position
  const fit = p.clone()
  const a = new Vector3(), b = new Vector3()
  const peak = (start: number, end: number, ref = fit) => {
    let maximum = 0
    for (let v = start*stride; v < end*stride; v++) {
      maximum = Math.max(maximum, a.fromBufferAttribute(p,v).distanceTo(b.fromBufferAttribute(ref,v)))
    }
    return maximum
  }
  actor.bones.leftUpperLeg.rotation.x = -0.77
  kit.reset()
  expect(peak(11,15)).toBeGreaterThan(0.003)
  expect(peak(11,15)).toBeLessThan(0.007)
  // The seat, folded hem, hip blend and opposite leg stay tailored.
  expect(peak(0,11)).toBeLessThan(1e-7)
  expect(peak(15,30)).toBeLessThan(1e-7)
  const pose = p.clone()
  actor.bones.hips.rotation.set(-0.28,1.7,0.21)
  actor.root.position.set(-0.4,0,1.5)
  kit.reset()
  expect(peak(0,30,pose)).toBeLessThan(1e-7)
  actor.bones.leftUpperLeg.rotation.x = 0
  kit.reset()
  expect(peak(0,30)).toBeLessThan(1e-7)
  kit.dispose()
  actor.dispose()
})
