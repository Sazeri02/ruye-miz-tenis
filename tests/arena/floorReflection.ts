import {
  DirectionalLight,
  OrthographicCamera,
  Scene,
  Vector3,
  WebGLRenderTarget,
  type InstancedMesh,
  type WebGLRenderer,
} from 'three'

// Flip a white light at constant incidence. Orthographic rays give each
// sample the same view direction. Subtracting the two linear images removes
// the diffuse contribution so a darker dye alone cannot pass the paint test.
export function floorReflection(arena: Scene, renderer: WebGLRenderer) {
  const scene = new Scene()
  const floor = (arena.getObjectByName('floor') as InstancedMesh).clone()
  const lamp = new DirectionalLight(0xffffff, 12)
  scene.add(floor, lamp)
  const camera = new OrthographicCamera(-4, 4, 2, -2, 1, 40)
  camera.position.set(10, 10, 0)
  camera.lookAt(0, 0, 0)
  const target = new WebGLRenderTarget(1024, 512)
  const previous = renderer.getRenderTarget()
  let peak = 0
  function sample(x: number, z: number, w: number, h: number) {
    const point = new Vector3(x, 0, z).project(camera)
    const u = Math.floor((1 + point.x) * target.width / 2) - (w - 1) / 2
    const v = Math.floor((1 + point.y) * target.height / 2) - (h - 1) / 2
    const pixels = new Uint8Array(w * h * 4)
    renderer.readRenderTargetPixels(target, u, v, w, h, pixels)
    let total = 0
    for (let i = 0; i < pixels.length; i += 4) {
      peak = Math.max(peak, pixels[i]!, pixels[i + 1]!, pixels[i + 2]!)
      total += pixels[i]! + pixels[i + 1]! + pixels[i + 2]!
    }
    return total / (3 * w * h)
  }
  function draw(x: number) {
    lamp.position.set(x, 10, 0)
    renderer.render(scene, camera)
    return {
      // Centre of the first slash and a patch beyond the print.
      paint: sample(1.6, 0.7535, 5, 3),
      bare: sample(1.6, 1.02, 5, 3),
      // Average larger areas to include many contacts and grain samples.
      polished: sample(0, 2.22, 45, 81),
      plain: sample(0, 3.65, 45, 81),
    }
  }
  try {
    renderer.setRenderTarget(target)
    const front = draw(10)
    const mirror = draw(-10)
    return {
      paint: mirror.paint - front.paint,
      bare: mirror.bare - front.bare,
      polished: mirror.polished - front.polished,
      plain: mirror.plain - front.plain,
      peak,
    }
  } finally {
    renderer.setRenderTarget(previous)
    target.dispose()
    floor.dispose()
  }
}
