import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three'
import type { Snapshot, StudioContext } from '../../src/contracts'
import { createModule } from '../../src/cloth'

/** Small animated rig exercising the same discovery and frame hooks as the app. */
export function rally(scene = new Scene()) {
  const root = new Group()
  scene.add(root)
  const shirt = new Mesh(new CylinderGeometry(0.19, 0.17, 0.55, 24, 12, true),
    new MeshStandardMaterial({ color: 0x0061b8, side: 2 }))
  shirt.scale.z = 0.62
  shirt.userData.cloth = 'jersey'
  shirt.position.y = 1.25
  root.add(shirt)
  const arm = new Group()
  arm.position.set(0.22, 1.5, 0)
  root.add(arm)
  const sleeve = new Mesh(new CylinderGeometry(0.075, 0.07, 0.16, 16, 6, true), shirt.material)
  sleeve.userData.cloth = 'sleeve'
  sleeve.position.y = -0.08
  arm.add(sleeve)
  const module = createModule({ scene } as StudioContext)
  const frame = (dt: number) => module.frame!({} as Snapshot, dt, 0)
  frame(0)
  function drive(t: number, dt: number) {
    root.position.x = 0.18 * Math.sin(7*t)
    shirt.rotation.y = 0.35 * Math.sin(8*t)
    arm.rotation.x = -0.75 + 0.68 * Math.sin(10*t)
    frame(dt)
  }
  return { root, shirt, arm, sleeve, module, frame, drive, scene }
}
