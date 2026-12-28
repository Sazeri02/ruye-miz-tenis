import {
  ribbonCoverage,
  matrixUploads,
  printCoverage,
  compareCuts,
  stripeCoverage,
  apronOcclusion,
  borderCoverage,
} from './probe'
import { broadside } from './broadcast'
import { floorReflection } from './floorReflection'
import {
  DirectionalLight,
  HemisphereLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
  PCFSoftShadowMap,
} from 'three'
import { createModule } from '../../src/arena'

const scene = new Scene()
const camera = new PerspectiveCamera(34, 16 / 9, 0.025, 75)
const renderer = new WebGLRenderer({ antialias: location.hash !== '#borders' })
renderer.setSize(1280, 720, false)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = PCFSoftShadowMap
const canvas = renderer.domElement
document.body.appendChild(canvas)
const light = new DirectionalLight(0xfff8f0, 1.45)
light.position.set(-1.1, 8, 1.2)
light.castShadow = true
light.shadow.mapSize.set(2048, 2048)
light.shadow.normalBias = 0.002
const fill = new DirectionalLight(0xe9efff, 1.05)
fill.position.set(3, 7, -3)
scene.add(light, fill, new HemisphereLight(0xdde7ff, 0xaebdd4, 1.18))
if (location.hash.startsWith('#gallery')) canvas.style.width = '640px'
const arena = createModule({ scene, camera, canvas, renderer, root: document.body })
switch (location.hash) {
  case '#ribbon':
    canvas.dataset.ribbon = JSON.stringify(ribbonCoverage(scene, camera, renderer))
    break
  case '#galleryUploads':
  case '#uploads':
    canvas.dataset[location.hash.slice(1)] = JSON.stringify(
      matrixUploads(scene, camera, renderer, arena),
    )
    break
  case '#ink':
    canvas.dataset.ink = JSON.stringify(printCoverage(scene, camera, renderer))
    break
  case '#reflection':
    canvas.dataset.reflection = JSON.stringify(floorReflection(scene, renderer))
    broadside(camera)
    break
  case '#apron':
    canvas.dataset.apron = JSON.stringify(apronOcclusion(scene, camera, renderer))
    break
  case '#borders':
    canvas.dataset.borders = JSON.stringify(borderCoverage(scene, camera, renderer))
    break
  case '#stripe':
    canvas.dataset.stripe = JSON.stringify(stripeCoverage(scene, camera, renderer))
    break
  case '#galleryCuts':
    renderer.setSize(640, 360, false)
    canvas.dataset.galleryCuts = JSON.stringify(compareCuts(scene, camera, renderer, arena, true))
    break
  case '#cuts':
    canvas.dataset.cuts = JSON.stringify(compareCuts(scene, camera, renderer, arena))
    break
  case '#broadcast':
    broadside(camera)
    break
  case '#galleryClap':
    arena.event?.(
      { kind: 'point', tick: 120 } as import('../../src/contracts').StudioEvent,
      {} as import('../../src/contracts').Snapshot,
    )
    arena.frame?.(
      { score: [6, 3], tick: 324, phase: 'point' } as import('../../src/contracts').Snapshot,
      1 / 60,
      0,
    )
  // fall through
  case '#gallery':
    canvas.style.width = ''
    camera.position.set(3.5, 1.95, -0.87)
    camera.lookAt(7.12, 1.69, -0.62)
    break
  case '#clap':
  case '#rest': {
    camera.position.set(3.3, 1.9, 0.05)
    camera.lookAt(7, 1.6, 0.09)
    if (location.hash === '#clap')
      arena.event?.(
        { kind: 'point', tick: 120 } as import('../../src/contracts').StudioEvent,
        {} as import('../../src/contracts').Snapshot,
      )
    arena.frame?.(
      { score: [6, 3], tick: 324, phase: 'point' } as import('../../src/contracts').Snapshot,
      1 / 60,
      0,
    )
    break
  }
  case '#galleryLeft':
  case '#galleryRight':
  case '#left':
  case '#right': {
    canvas.style.width = ''
    camera.position.set(3.3, 1.9, 0.05)
    camera.lookAt(7, 1.6, 0.09)
    const position = { x: 0, y: 0.97, z: location.hash.toLowerCase().endsWith('left') ? -1.7 : 1.7 }
    arena.frame?.(
      {
        score: [5, 3],
        tick: 324,
        phase: 'rally',
        ball: { position },
      } as import('../../src/contracts').Snapshot,
      1 / 60,
      0,
    )
    break
  }
  case '#hands':
    camera.position.set(-3.473, 1.329, 0.195)
    camera.lookAt(-3.664, 1.109, 0.118)
    break
  case '#knuckles':
  case '#game':
  case '#fist':
  case '#point0':
  case '#point1': {
    const side = ['#point0', '#fist', '#knuckles'].includes(location.hash) ? 0 : 1
    camera.position.set(-1.55, 1.26, 0)
    camera.lookAt(-3.7, 1.18, 0)
    if (location.hash === '#fist') {
      camera.position.set(-2.92, 1.674, 0.48)
      camera.lookAt(-3.73, 1.674, 0.48)
    }
    if (location.hash === '#knuckles') {
      camera.position.set(-3.687, 1.77, 0.611)
      camera.lookAt(-3.912, 1.686, 0.482)
    }
    const state = {
      tick: 240,
      phase: location.hash === '#game' ? 'game' : 'point',
      score: location.hash === '#game' ? [6, 11] : [6, 4],
      games: [1, 0],
      server: 0,
    } as import('../../src/contracts').Snapshot
    arena.event?.({ tick: 120, side, kind: 'point' } as import('../../src/contracts').StudioEvent, state)
    arena.frame?.(state, 1 / 60, 0)
    break
  }
  case '#console':
    arena.frame?.(
      { score: [10, 8], games: [2, 1], server: 0 } as import('../../src/contracts').Snapshot,
      0,
      0,
    )
    camera.position.set(-3.816, 1.94, 0.08)
    camera.lookAt(-3.69, 1.126, 0.01)
    break
  case '#desknear':
  case '#deskfar':
  case '#desk':
    camera.position.set(-1.12, 1.46, 0.62)
    camera.lookAt(-3.7, 1.12, 0)
    const z = location.hash === '#desknear' ? 1.68 : location.hash === '#deskfar' ? -1.68 : 0
    arena.frame?.(
      {
        score: [10, 8],
        games: [2, 1],
        server: z < 0 ? 1 : 0,
        tick: 144,
        phase: 'rally',
        ball: { position: { x: 0, y: 1, z } },
      } as import('../../src/contracts').Snapshot,
      0,
      0,
    )
    break
  case '#braces':
    camera.position.set(-5.72, 0.83, -2.61)
    camera.lookAt(-4.46, 0.34, -1.91)
    break
  case '#board':
    camera.position.set(-2.1, 0.71, -2.55)
    camera.lookAt(-4.2, 0.42, -2.8)
    break
  case '#word':
    camera.position.set(-2.32, 0.61, -5.11)
    camera.lookAt(-4.2, 0.43, -5.08)
    break
  case '#blink':
    arena.frame?.(
      { score: [0, 0], tick: 498, phase: 'point' } as import('../../src/contracts').Snapshot,
      1 / 60,
      0,
    )
  // fall through
  case '#face':
    camera.position.set(-3.421, 1.597, 0)
    camera.lookAt(-3.972, 1.596, 0)
    break
  case '#profile':
    camera.position.set(-3.716, 1.54, -0.467)
    camera.lookAt(-3.972, 1.596, 0)
    break
  case '#uniform':
    camera.position.set(-3.235, 1.41, -0.137)
    camera.lookAt(-3.958, 1.33, 0)
    break
  case '#frame':
    camera.position.set(2.92, 1.02, 1.43)
    camera.lookAt(0, 0.49, 0)
    break
  case '#crossing':
    camera.position.set(0.915, 0.421, 0.135)
    camera.lookAt(0.631, 0.376, 0)
    break
  case '#corner':
    camera.position.set(1.11, 0.879, 1.836)
    camera.lookAt(0.693, 0.712, 1.267)
    break
  case '#deck':
    camera.position.set(0.68, 1.22, 1.885)
    camera.lookAt(0.187, 0.76, 1.156)
    break
  case '#badge':
    camera.position.set(1.065, 0.712, 0.87)
    camera.lookAt(0.715, 0.705, 0.818)
    break
  case '#rail':
    camera.position.set(-3.51, 0.82, -3.45)
    camera.lookAt(-4.2, 0.59, -3.17)
    break
  case '#platform':
    camera.position.set(-1.36, 1.97, -6.59)
    camera.lookAt(0, 1.73, -10)
    break
  case '#footwork':
    camera.position.set(2.6, 1.54, 4.6)
    camera.lookAt(0, 0.1, 2.28)
    break
  case '#mat':
    camera.position.set(0, 5.5, 4.41)
    camera.lookAt(0, 0, 4.4)
    break
  case '#deskfeet':
    camera.position.set(-1.85, 1.12, -0.52)
    camera.lookAt(-3.56, 0.27, 0)
    break
  case '#towels':
    camera.position.set(1.64, 1.25, -0.92)
    camera.lookAt(3.65, 0.32, 0)
    break
  case '#concourse':
    camera.position.set(-7.9, 3.77, -2.25)
    camera.lookAt(-13.2, 3.86, -4.92)
    break
  case '#bank':
    camera.position.set(1.25, 2.7, -3)
    camera.lookAt(-8.65, 2.39, -4.92)
    break
  case '#aisle':
    camera.position.set(-3.25, 1.53, -4.5)
    camera.lookAt(-8.2, 1.83, -4.97)
    break
  case '#seats':
    camera.position.set(-5.49, 1.87, -2.95)
    camera.lookAt(-7.2, 1.16, -1.98)
    break
  case '#stand':
    camera.position.set(-2, 2.25, -5.6)
    camera.lookAt(1, 1.6, -10)
    break
  case '#mesh':
    renderer.setSize(640, 360, false)
    camera.position.set(0, 3.05, 5.1)
    camera.lookAt(0, 0.836, 0)
    break
  case '#thread': {
    const screws = scene.getObjectByName('alloy-screw')!
    const draw = (visible: boolean) => {
      screws.visible = visible
      renderer.render(scene, camera)
      return { ...renderer.info.render }
    }
    const delta = () => {
      const absent = draw(false),
        present = draw(true)
      return [present.calls - absent.calls, present.triangles - absent.triangles]
    }
    const near = () => {
      camera.fov = 34
      camera.updateProjectionMatrix()
      camera.position.set(0.945, 0.652, -0.171)
      camera.lookAt(0.771, 0.725, 0)
      return delta()
    }
    const first = near()
    broadside(camera)
    canvas.dataset.thread = JSON.stringify([first, delta(), near()])
    break
  }
  case '#tape':
    camera.position.set(0.827, 0.934, 0.089)
    camera.lookAt(0.86, 0.899, 0)
    break
  case '#post':
    camera.position.set(1.024, 0.806, 0.428)
    camera.lookAt(0.825, 0.793, 0)
    break
  case '#knob':
    camera.position.set(0.945, 0.652, -0.171)
    camera.lookAt(0.771, 0.725, 0)
    break
  case '#net':
    camera.position.set(1.16, 1.06, 0.68)
    camera.lookAt(0.69, 0.8, 0)
    break
  case '#wide':
    camera.position.set(5.7, 5.9, 8.1)
    camera.lookAt(0, 1.25, 0)
    break
  case '#shadow':
  case '#side':
    camera.position.set(3.85, 1.4, 1.8)
    camera.lookAt(0, 0.72, 0)
    break
  default:
    camera.position.set(0.22, 2.9, 6.05)
    camera.lookAt(0, 0.66, 0)
}
const shadow: string[] = []
if (location.hash === '#shadow') {
  scene.traverse((node) => {
    if (node.castShadow)
      node.onBeforeShadow = () => {
        shadow.push(node.name)
      }
  })
}
renderer.render(scene, camera)
if (shadow.length) canvas.dataset.shadow = JSON.stringify(shadow)
canvas.dataset.stats = JSON.stringify(renderer.info.render)
window.addEventListener(
  'pagehide',
  () => {
    arena.dispose?.()
    renderer.dispose()
  },
  { once: true },
)
