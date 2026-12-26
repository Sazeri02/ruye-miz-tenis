import { CylinderGeometry, Group, Mesh, MeshStandardMaterial } from 'three'
import type { StudioContext, StudioModule } from '../contracts'

// Match native/paddle Equipment in metres. Blade lies in local XY with
// the forehand rubber facing +Z and the grip along -Y.
export function paddles({ scene }: StudioContext): StudioModule {
  const wood = new MeshStandardMaterial({ color: 0xc99564, roughness: .64 })
  const red = new MeshStandardMaterial({ color: 0xc71826, roughness: .62 })
  const black = new MeshStandardMaterial({ color: 0x19171a, roughness: .58 })
  const edge = new MeshStandardMaterial({ color: 0x233f50, roughness: .61 })
  const blade = new CylinderGeometry(1, 1, .006, 48).rotateX(Math.PI / 2).scale(.075, .079, 1)
  const rubber = new CylinderGeometry(1, 1, .003, 48).rotateX(Math.PI / 2).scale(.0748, .0788, 1)
  const grip = new CylinderGeometry(.013, .018, .12, 12).scale(1, 1, .73)
  const band = new CylinderGeometry(.0181, .0181, .006, 12).scale(1, 1, .73)

  const pairs = [0, 1].map(side => {
    const root = new Group()
    root.name = 'Match paddle ' + side
    function part(shape: CylinderGeometry, material: MeshStandardMaterial, y: number, z = 0) {
      const mesh = new Mesh(shape, material)
      mesh.castShadow = mesh.receiveShadow = true
      mesh.position.set(0, y, z)
      root.add(mesh)
    }
    part(blade, wood, 0)
    part(rubber, red, 0, .0045)
    part(rubber, black, 0, -.0045)
    part(grip, wood, -.126)
    part(band, edge, -.181)
    scene.add(root)
    return root
  })
  return {
    frame(state) {
      for (let side = 0; side < 2; ++side) {
        pairs[side].position.copy(state.players[side].paddle)
        pairs[side].quaternion.copy(state.players[side].rotation).normalize()
      }
    },
    dispose() {
      scene.remove(...pairs)
      for (const resource of [blade, rubber, grip, band, wood, red, black, edge]) resource.dispose()
    }
  }
}
