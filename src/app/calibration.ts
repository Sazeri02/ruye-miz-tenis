import { BoxGeometry, DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, SphereGeometry } from 'three'
import { TABLE, type StudioContext, type StudioModule } from '../contracts'

// An SI-scale alignment fixture for checkouts without the arena department.
export function calibration({ scene, renderer }: StudioContext): StudioModule {
  const key = new DirectionalLight(0xfff2de, 2.6)
  key.position.set(2, 6, 1)
  const shadows = renderer.shadowMap.enabled
  renderer.shadowMap.enabled = key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: .5, far: 12 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.normalBias = .004
  const fill = new HemisphereLight(0xdfeeff, 0x344553, 1.7)
  const meshes: Mesh<BoxGeometry | SphereGeometry, MeshStandardMaterial>[] = []
  function add(geometry: BoxGeometry | SphereGeometry, color: number, x = 0, y = 0, z = 0) {
    const mesh = new Mesh(geometry, new MeshStandardMaterial({ color }))
    mesh.position.set(x, y, z)
    mesh.castShadow = mesh.receiveShadow = true
    meshes.push(mesh)
    scene.add(mesh)
    return mesh
  }
  const { width, length, height, netHeight, ballRadius } = TABLE
  scene.add(key, fill)
  add(new BoxGeometry(80, .02, 80), 0x662630, 0, -.01)
  add(new BoxGeometry(width, .045, length), 0x104867, 0, height - .0225)
  const net = add(new BoxGeometry(width + .305, netHeight, .004), 0x161c20, 0, height + netHeight / 2)
  net.material.transparent = true
  net.material.opacity = .58
  net.castShadow = false
  add(new BoxGeometry(width + .305, .013, .006), 0xeaeaea, 0, height + netHeight)
  for (const sign of [-1, 1]) {
    add(new BoxGeometry(.015, netHeight + .03, .018), 0x171b20,
      sign * (width / 2 + netHeight), height + netHeight / 2 - .015)
    add(new BoxGeometry(.02, .001, length), 0xffffff, sign * (width / 2 - .01), height)
    add(new BoxGeometry(width, .001, .02), 0xffffff, 0, height, sign * (length / 2 - .01))
    for (const end of [-1, 1])
      add(new BoxGeometry(.06, height - .045, .06), 0x15222a, sign * .61, (height - .045) / 2, end * 1.07)
  }
  const ball = add(new SphereGeometry(ballRadius, 24, 16), 0xffffff)
  return {
    frame(state) { ball.position.copy(state.ball.position) },
    dispose() {
      renderer.shadowMap.enabled = shadows
      key.dispose()
      scene.remove(key, fill, ...meshes)
      for (const mesh of meshes) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    }
  }
}
