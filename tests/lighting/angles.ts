import {
  Color, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene, WebGLRenderer, WebGLRenderTarget,
  type Material,
} from 'three'
import type { StudioModule } from '../../src/contracts'
import { createModule as render } from '../../src/render'
import { createModule as lights } from '../../src/lighting'
import { createModule as animate } from '../../src/animation'
import { createModule as players } from '../../src/characters'
import { createModule as cloth } from '../../src/cloth'
import { createModule as arena } from '../../src/arena'
import { createModule as surfaces } from '../../src/materials'
import { BroadcastRig, type CameraCue } from '../../src/broadcast'
import { loadEngine } from '../../src/app/engine'
import { matchBall } from '../../src/app/matchBall'
import { paddles } from '../../src/app/paddles'

const root = document.querySelector('main')!
const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
const canvas = renderer.domElement
root.append(canvas)
const scene = new Scene()
const camera = new PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 120)
const ctx = { root, renderer, canvas, scene, camera }
const director = new BroadcastRig(1, camera)
const presenter = render(ctx)
const material = surfaces(ctx)
const modules: StudioModule[] = [presenter, material, matchBall(ctx, material), arena(ctx), lights(ctx), animate(ctx)]
const actors = players(ctx)
modules.push(actors, cloth(ctx), paddles(ctx))
for (const m of modules) m.resize?.(innerWidth, innerHeight, 1)
const engine = await loadEngine()
const state = engine.reset(1)
const [near, far] = state.players
const ball = state.ball.position
const cues: Record<string, CameraCue> = {
  sideline: { shot: 'sideline', subjects: state.players },
  near: { shot: 'reaction', player: near.position, elapsed: 1 },
  far: { shot: 'reaction', player: far.position, elapsed: 1 },
  approach: { shot: 'approach', ball, impact: ball, relativeTime: -0.25 },
  follow: { shot: 'follow', ball, impact: ball, relativeTime: 0.25 },
  player: { shot: 'player', player: near.position, opponent: far.position },
}

// Render an unlit ID pass into a separate depth buffer for measurement only.
// Keep the production image on the canvas. Count only interior, visible pixels.
const mask = new WebGLRenderTarget(canvas.width, canvas.height)
const unlit = (id: number) => new MeshBasicMaterial({ color: new Color(id / 255, 0, 0), toneMapped: false })
const black = unlit(0)
const labels = actors.athletes.flatMap(({ meshes }, side) => [
  { mesh: meshes.skin, name: 'skin' + side }, { mesh: meshes.jersey, name: 'jersey' + side },
]).map((tag, i) => ({ ...tag, id: 48 * (i + 1), material: unlit(48 * (i + 1)) }))
const original = new Map<Mesh, Material | Material[]>()
const pixels = new Uint8Array(canvas.width * canvas.height * 4)
const ids = new Uint8Array(pixels.length)
const gl = renderer.getContext()
function inspect(view: string) {
  director.frame(cues[view], camera.aspect)
  for (const m of modules) m.frame?.(state, 0, 0)
  presenter.present()
  gl.readPixels(0, 0, canvas.width, canvas.height, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
  const shadows = renderer.shadowMap.enabled
  try {
    scene.traverse(mesh => {
      if (!(mesh instanceof Mesh)) return
      original.set(mesh, mesh.material)
      mesh.material = labels.find(t => t.mesh === mesh)?.material ?? black
    })
    renderer.shadowMap.enabled = false
    renderer.setRenderTarget(mask)
    renderer.render(scene, camera)
    renderer.readRenderTargetPixels(mask, 0, 0, canvas.width, canvas.height, ids)
  } finally {
    renderer.setRenderTarget(null)
    renderer.shadowMap.enabled = shadows
    original.forEach((m, mesh) => { mesh.material = m })
    original.clear()
  }
  const row = canvas.width * 4
  return labels.map(({ name, id }) => {
    const samples: number[] = []
    let clipped = 0
    for (let i = row + 4; i < ids.length - row - 4; i += 4) {
      if (ids[i] !== id || ids[i - 4] !== id || ids[i + 4] !== id ||
          ids[i - row] !== id || ids[i + row] !== id) continue
      const r = pixels[i], g = pixels[i + 1], b = pixels[i + 2]
      if (Math.max(r, g, b) > 250) clipped++
      samples.push(0.2126 * r + 0.7152 * g + 0.0722 * b)
    }
    samples.sort((a, b) => a - b)
    const y = samples.length ? [0.1, 0.5, 0.9].map(q => Math.round(samples[Math.floor(samples.length * q)])) : []
    return { name, n: samples.length, y, clipped }
  })
}
Object.assign(window, { inspectLighting: inspect })
canvas.dataset.angles = 'ready'
