import { Mesh, MeshStandardMaterial, SphereGeometry, type Material } from 'three'
import { TABLE, type StudioContext, type StudioModule } from '../contracts'

interface Materials extends StudioModule { get?(surface: 'ball'): Material }

// Scene identity and position belong to the host. Physics remains in C++.
export function matchBall({ scene }: StudioContext, materials?: Materials): StudioModule {
  const shared = materials?.get?.('ball')
  const surface = shared ?? new MeshStandardMaterial({ color: 0xfffcf1, roughness: .46 })
  const mesh = new Mesh(new SphereGeometry(TABLE.ballRadius, 32, 20), surface)
  mesh.name = 'Match ball'
  mesh.castShadow = mesh.receiveShadow = true
  scene.add(mesh)
  return {
    frame(state) { mesh.position.copy(state.ball.position) },
    dispose() {
      scene.remove(mesh)
      mesh.geometry.dispose()
      if (!shared) surface.dispose()
    }
  }
}
