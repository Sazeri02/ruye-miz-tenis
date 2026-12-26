import { it, expect } from 'vitest'
import { Matrix4, Scene, Vector3, type SkinnedMesh } from 'three'
import { createAthlete, createModule as characters } from '../../src/characters'
import { createModule as animation } from '../../src/animation'
import type { StudioContext } from '../../src/contracts'
import { inspectionPose } from './start'
import { bindGarment, createModule } from '../../src/cloth'

it.each([
  ['match','cut'], ['compact','cut'], ['match','240Hz'], ['compact','240Hz'],
] as const)('aligns %s normals with the posed sleeve at %s', (level, cadence) => {
  const actor = createAthlete(0,level)
  const mesh = actor.meshes.jersey
  const cloth = bindGarment(mesh,'jersey')
  actor.bones.rightUpperArm.rotation.set(-0.87,0.27,-0.44)
  actor.root.rotation.y = 1.36
  actor.root.position.set(0.25,0,1.2)
  actor.root.updateMatrixWorld(true)
  cloth.reset()
  if (cadence === '240Hz') {
    cloth.update(1/240)
    actor.bones.rightUpperArm.rotation.x -= 0.06
    actor.root.updateMatrixWorld(true)
    cloth.update(1/240)
    const position = mesh.geometry.getAttribute('position')
    const before = position.array.slice()
    actor.bones.rightUpperArm.rotation.x -= 0.06
    actor.root.updateMatrixWorld(true)
    cloth.update(1/240)
    expect(position.array).toEqual(before)
  }
  const n = level === 'match' ? 24 : 16
  const stride = n+1, right = stride*(27+14)+n
  const worst = normalError(mesh, right+8*stride, right+13*stride, stride)
  expect(worst).toBeLessThan(0.001)
  cloth.dispose()
  actor.dispose()
})

it.each(['match','compact'] as const)('retains %s panel motion when helper weights come first', detail => {
  const original = createAthlete(0,detail)
  const reordered = createAthlete(0,detail)
  const { skinIndex, skinWeight } = reordered.meshes.jersey.geometry.attributes
  const bones = reordered.meshes.jersey.skeleton.bones
  let swapped = 0
  for (let i = 0; i < skinIndex.count; i++) {
    if (!bones[skinIndex.getY(i)].name.endsWith('Deltoid')) continue
    skinIndex.setXY(i,skinIndex.getY(i),skinIndex.getX(i))
    skinWeight.setXY(i,skinWeight.getY(i),skinWeight.getX(i))
    swapped++
  }
  expect(swapped).toBeGreaterThan(0)
  const samples = [original,reordered].map(actor => {
    const mesh = actor.meshes.jersey
    const cloth = bindGarment(mesh,'jersey')
    actor.bones.rightUpperArm.rotation.set(-1.24,0.67,-0.42)
    actor.root.updateMatrixWorld(true)
    cloth.reset()
    const sample = mesh.geometry.attributes.position.array.slice()
    cloth.dispose()
    actor.dispose()
    return sample
  })
  let worst = 0
  for (let i = 0; i < samples[0].length; i++) {
    worst = Math.max(worst,Math.abs(samples[0][i]-samples[1][i]))
  }
  expect(worst).toBeLessThan(1e-7)
})

// Compare the rendered skin transform against normals calculated from
// posed triangles. Exclude split UV edges with only half a triangle fan.
function normalError(mesh: SkinnedMesh, start: number, end: number, stride: number) {
  const tri = mesh.geometry.index!.array
  const { position, normal, skinIndex, skinWeight } = mesh.geometry.attributes
  const points = Array.from({length:position.count},(_,i) => mesh.getVertexPosition(i,new Vector3()))
  const vectors = points.map(() => new Vector3())
  const a = new Vector3(), b = new Vector3()
  for (let i = 0; i < tri.length; i += 3) {
    const x = tri[i], y = tri[i+1], z = tri[i+2]
    a.subVectors(points[y], points[x]).cross(b.subVectors(points[z],points[x]))
    for (const j of [x,y,z]) vectors[j].add(a)
  }
  const mat = new Matrix4()
  const s = mesh.skeleton
  let worst = 0
  for (let v = start; v < end; v++) {
    if ((v-start)%stride === 0 || (v-start)%stride === stride-1) continue
    const direction = new Vector3()
    const base = new Vector3().fromBufferAttribute(normal,v)
    for (let c = 0; c < 4; c++) {
      const w = skinWeight.getComponent(v,c)
      if (!w) continue
      const j = skinIndex.getComponent(v,c)
      mat.multiplyMatrices(s.bones[j].matrixWorld,s.boneInverses[j])
      direction.addScaledVector(base.clone().transformDirection(mat),w)
    }
    direction.transformDirection(mesh.bindMatrixInverse)
    worst = Math.max(worst, direction.angleTo(vectors[v]))
  }
  return worst
}

it.each([
  ['match','cut'], ['compact','cut'], ['match','240Hz'], ['compact','240Hz'],
] as const)('follows the posed %s thighs through a planted turn at %s', (detail, cadence) => {
  const actor = createAthlete(1,detail)
  const mesh = actor.meshes.shorts
  const cloth = bindGarment(mesh,'shorts')
  actor.bones.rightUpperLeg.rotation.set(-0.91,0.27,-0.36)
  actor.bones.leftUpperLeg.rotation.set(-0.64,-0.23,0.24)
  actor.root.rotation.y = 1.36
  actor.root.position.set(0.25,0,1.2)
  actor.root.updateMatrixWorld(true)
  cloth.reset()
  if (cadence === '240Hz') {
    const p = mesh.geometry.attributes.position
    cloth.update(1/240)
    actor.bones.leftUpperLeg.rotation.x += 0.09
    actor.root.updateMatrixWorld(true)
    cloth.update(1/240)
    const before = p.array.slice()
    actor.bones.rightUpperLeg.rotation.x += 0.08
    actor.root.updateMatrixWorld(true)
    cloth.update(1/240)
    expect(p.array).toEqual(before)
  }
  const stride = detail === 'match' ? 25 : 17
  const worst = normalError(mesh, 6*stride, 30*stride, stride)
  expect(worst).toBeLessThan(0.001)
  cloth.dispose()
  actor.dispose()
})

it.each(['match','compact'] as const)('lights the seated %s torso in a low return', detail => {
  const actor = createAthlete(0,detail)
  const mesh = actor.meshes.jersey
  const cloth = bindGarment(mesh,'jersey')
  actor.bones.spine.rotation.set(-0.46,0.45,-0.18)
  actor.bones.chest.rotation.set(0.25,-0.13,0.05)
  actor.root.rotation.y = -0.85
  actor.root.updateMatrixWorld(true)
  cloth.reset()
  const stride = detail === 'match' ? 25 : 17
  const worst = normalError(mesh, stride, 20*stride, stride)
  expect(worst).toBeLessThan(0.001)
  cloth.dispose()
  actor.dispose()
})

it.each(['match','compact'] as const)('updates the %s blend under a translated joint before the next step', detail => {
  const actor = createAthlete(0,detail)
  const mesh = actor.meshes.jersey
  const cloth = bindGarment(mesh,'jersey')
  const p = mesh.geometry.attributes.position
  const before = p.array.slice()
  actor.bones.spine.position.z += 0.014
  actor.root.updateMatrixWorld(true)
  cloth.update(1/240)
  expect(p.array).toEqual(before)
  const stride = detail === 'match' ? 25 : 17
  expect(normalError(mesh, stride, 20*stride, stride)).toBeLessThan(0.001)
  cloth.dispose()
  actor.dispose()
})

it.each(['match','compact'] as const)('fits the first retargeted %s pose at zero elapsed time', detail => {
  const ctx = { scene: new Scene(), canvas: { clientWidth: detail === 'match' ? 820 : 390 } } as StudioContext
  const motion = animation(ctx)
  const actors = characters(ctx)
  const cloth = createModule(ctx)
  const state = inspectionPose()
  motion.frame!(state,0,0)
  actors.frame!(state,0,0)
  cloth.frame!(state,0,0)
  const stride = detail === 'match' ? 25 : 17
  for (const { meshes } of actors.athletes) {
    const torso = normalError(meshes.jersey,stride,20*stride,stride)
    const thighs = normalError(meshes.shorts,6*stride,30*stride,stride)
    expect(Math.max(torso,thighs)).toBeLessThan(0.001)
  }
  cloth.dispose!()
  actors.dispose!()
  motion.dispose?.()
})
