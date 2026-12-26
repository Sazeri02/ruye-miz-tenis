import { PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import type { CreateModule, StudioContext, StudioModule } from '../contracts'
import { loadEngine } from './engine'
import { createLoop } from './loop'
import { fitCourt } from './framing'
import { matchBall } from './matchBall'
import { calibration, fallbackLights } from './calibration'

const root = document.querySelector<HTMLElement>('#app')!
const factories = import.meta.glob<{ createModule?: CreateModule }>(
  ['../*/index.ts', '!../contracts/index.ts', '!../app/index.ts'], { eager: true }
)
const order = ['design', 'perf', 'render', 'materials', 'arena', 'lighting', 'characters',
  'controls', 'ai', 'animation', 'cloth', 'broadcast', 'vfx', 'audio', 'tournament', 'career', 'ui']

function report(error: unknown) {
  console.error(error)
  root.textContent = 'Unable to start the match. Check WebGL 2 and run npm run release to build the engine.'
}

async function boot() {
  const engine = await loadEngine()
  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  const canvas = renderer.domElement
  canvas.style.cssText = 'display:block;width:100vw;height:100dvh'
  canvas.setAttribute('aria-label', 'Table tennis court')
  root.replaceChildren(canvas)
  const camera = new PerspectiveCamera(34, 1, 0.04, 120)
  camera.position.set(1.25, 2.35, 5.4)
  camera.lookAt(0, .72, 0)
  const ctx: StudioContext = { scene: new Scene(), camera, renderer, root, canvas }
  const modules: StudioModule[] = []
  let raf = 0
  const controller = new AbortController()
  const options = { signal: controller.signal }
  function stop() {
    cancelAnimationFrame(raf)
    controller.abort()
    for (const m of modules.reverse()) m.dispose?.()
    renderer.dispose()
  }
  try {
    for (const name of order) {
      const create = factories['../' + name + '/index.ts']?.createModule
      if (create) modules.push(create(ctx))
      else if (name === 'arena') modules.push(calibration(ctx))
      else if (name === 'lighting') modules.push(fallbackLights(ctx))
      if (name === 'materials') modules.push(matchBall(ctx, create ? modules.at(-1) : undefined))
    }
    const loop = createLoop(engine, modules, 1)
    function resize() {
      const width = Math.max(innerWidth, 1), height = Math.max(innerHeight, 1)
      const ratio = Math.min(devicePixelRatio, width < 768 ? 1.25 : 2)
      camera.aspect = width / height
      camera.updateProjectionMatrix()
      if (!factories['../broadcast/index.ts']?.createModule) fitCourt(camera)
      renderer.setPixelRatio(ratio)
      renderer.setSize(width, height)
      for (const m of modules) m.resize?.(width, height, ratio)
    }
    function draw(now: number) {
      try {
        const result = loop.advance(now)
        renderer.render(ctx.scene, camera)
        canvas.dataset.tick = String(result.tick)
        raf = requestAnimationFrame(draw)
      } catch (error) {
        stop()
        report(error)
      }
    }
    resize()
    window.addEventListener('resize', resize, options)
    document.addEventListener('visibilitychange', () => loop.pause(), options)
    import.meta.hot?.dispose(stop)
    raf = requestAnimationFrame(draw)
  } catch (error) {
    stop()
    throw error
  }
}

void boot().catch(report)
