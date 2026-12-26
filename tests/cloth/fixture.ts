import { CapsuleGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Scene } from 'three'
import type { Snapshot, StudioContext } from '../../src/contracts'
import { createModule } from '../../src/cloth'

/** Small animated rig exercising the same discovery and frame hooks as the app. */
export function rally(scene = new Scene(), tailored = false) {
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
  if (tailored) {
    // Denser, tapered torso for visual inspections. Keep the lower-resolution
    // cylinder above as a calibrated motion and seam test.
    shirt.geometry.dispose()
    const g = new CylinderGeometry(1, 1, 0.55, 44, 28, true)
    const p = g.getAttribute('position')
    for (let i = 0; i < p.count; i++) {
      const t = 0.5 - p.getY(i) / 0.55
      const shoulder = Math.min(1, t / 0.13)
      const x = p.getX(i), z = p.getZ(i)
      const width = 0.184 + 0.027 * Math.cos(4.6*t) - 0.122 * (1-shoulder)**2
      const depth = 0.115 + 0.012 * Math.sin(5.7*t) - 0.043 * (1-shoulder)**2
      p.setXYZ(i, x * width, p.getY(i) - 0.017*x*x*(1-t), z * depth)
    }
    g.computeVertexNormals()
    shirt.scale.z = 1
    shirt.geometry = g
    const skin = new MeshStandardMaterial({ color: 0xaf7258 })
    const upper = new Mesh(new CapsuleGeometry(0.053, 0.24, 8, 20), skin)
    upper.position.y = -0.163
    arm.add(upper)
    sleeve.geometry.dispose()
    sleeve.geometry = new CylinderGeometry(0.083, 0.069, 0.187, 24, 12, true)
    const cap = sleeve.geometry.getAttribute('position')
    for (let i = 0; i < cap.count; i++) {
      const h = Math.max(0, (cap.getY(i)-0.026) / 0.0675)
      const radius = h > 0.999 ? 0 : Math.sqrt(1-h*h)
      cap.setXYZ(i, cap.getX(i)*radius, cap.getY(i), cap.getZ(i)*radius)
    }
    sleeve.geometry.computeVertexNormals()
    sleeve.position.y = -0.048
    const other = arm.clone()
    other.position.x = -0.172
    other.rotation.z = -0.38
    other.rotation.x = -0.3
    root.add(other)
    arm.position.x = 0.172
    arm.rotation.z = 0.38
    arm.position.y = other.position.y = 1.44
  }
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
