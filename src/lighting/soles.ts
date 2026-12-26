import { Bone, type Object3D, Vector3, Vector4 } from 'three'

// Optional character adapter. Read final world transforms after pose retargeting.
// Keep the root-based contact when the character department is absent.
export function soleContacts() {
  const soles = Array.from({ length: 4 }, () => new Vector4(0, 0, 0, 0))
  const feet: (Bone | undefined)[] = []
  const point = new Vector3()
  const forward = new Vector3()
  const roots: (Object3D | undefined)[] = []
  let childCount = -1

  function sample(scene: Object3D) {
    if (childCount !== scene.children.length ||
        (roots[0] && roots[0].parent !== scene) || (roots[1] && roots[1].parent !== scene)) {
      childCount = scene.children.length
      for (let side = 0; side < 2; side++) {
        const root = scene.children.find(item => item.name === 'athlete-' + side)
        roots[side] = root
        for (let j = 0; j < 2; j++) {
          const joint = root?.getObjectByName(j ? 'rightFoot' : 'leftFoot')
          feet[2 * side + j] = joint instanceof Bone ? joint : undefined
        }
      }
    }
    for (let i = 0; i < 4; i++) {
      const foot = feet[i]
      if (!foot || !foot.parent) {
        soles[i].set(0, 0, 0, 0)
        continue
      }
      // The shoe centre is forward of the ankle. Encode fading with lift
      // in the projected forward vector's length.
      point.set(0, -0.092, 0.07).applyMatrix4(foot.matrixWorld)
      forward.setFromMatrixColumn(foot.matrixWorld, 2)
      forward.y = 0
      forward.normalize().multiplyScalar(Math.exp(-15 * Math.max(0, point.y)))
      soles[i].set(point.x, point.z, forward.x, forward.z)
    }
  }
  return { soles, sample }
}
