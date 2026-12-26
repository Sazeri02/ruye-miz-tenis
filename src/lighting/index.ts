import {
  Group, HemisphereLight, NeutralToneMapping, PCFShadowMap, SpotLight, SRGBColorSpace,
} from 'three'
import { TABLE, type StudioContext, type StudioModule } from '../contracts'
import { ceilingProbe, hangCeiling, height, railX } from './ceiling'
import { contactShadows } from './contacts'

export type LightingQuality = 'low' | 'medium' | 'high'

/** Attach once to the app scene. A narrow viewport gets contact shadows only. */
export function createModule(ctx: StudioContext): StudioModule {
  const w = ctx.canvas.clientWidth || ctx.canvas.width
  return createLighting(ctx, w < 720 ? 'low' : w < 1280 ? 'medium' : 'high')
}

export function createLighting({ scene, renderer }: StudioContext, quality: LightingQuality): StudioModule {
  const rig = new Group()
  rig.name = 'Tournament lighting'
  const releaseCeiling = hangCeiling(rig)
  const contacts = contactShadows(rig, quality === 'low')
  const previous = {
    mapping: renderer.toneMapping, exposure: renderer.toneMappingExposure,
    output: renderer.outputColorSpace, shadows: renderer.shadowMap.enabled,
    filter: renderer.shadowMap.type,
  }
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 0.90
  renderer.shadowMap.enabled = quality !== 'low'
  renderer.shadowMap.type = PCFShadowMap

  // Aggregate the long banks into two cones. The second bank opens the
  // shadows without requiring a second shadow-map pass.
  const key = new SpotLight(0xfff8ed, 112, 18, 0.85, 0.48, 2)
  const fill = new SpotLight(0xe3efff, 65, 18, 0.91, 0.48, 2)
  key.name = 'Court key'
  fill.name = 'Court fill'
  key.position.set(railX, height, 0)
  fill.position.set(-railX, height, 0)
  key.target.position.y = fill.target.position.y = TABLE.height
  key.castShadow = quality !== 'low'
  const size = Math.min(renderer.capabilities.maxTextureSize, quality === 'high' ? 2048 : 1024)
  key.shadow.mapSize.set(size, size)
  key.shadow.camera.near = 3
  key.shadow.camera.far = 18
  key.shadow.bias = -0.00012
  key.shadow.normalBias = 0.003
  key.shadow.radius = 1.45 * size / 1024
  key.shadow.intensity = 0.68
  // Compensate the missing diffuse probe contribution on narrow screens.
  const sky = quality === 'low' && !scene.environment
    ? new HemisphereLight(0xeff6ff, 0xa67570, 2.16)
    : new HemisphereLight(0xe0eeff, 0xb78b82, 0.55)
  rig.add(key, key.target, fill, fill.target, sky)
  const probe = !scene.environment && quality !== 'low'
    ? ceilingProbe(quality === 'high' ? 256 : 128, TABLE.height) : null
  if (probe) scene.environment = probe
  scene.add(rig)
  let disposed = false
  return {
    frame: contacts.frame,
    dispose() {
      if (disposed) return
      disposed = true
      rig.removeFromParent()
      key.dispose()
      fill.dispose()
      contacts.dispose()
      releaseCeiling()
      if (scene.environment === probe) scene.environment = null
      probe?.dispose()
      renderer.toneMapping = previous.mapping
      renderer.toneMappingExposure = previous.exposure
      renderer.outputColorSpace = previous.output
      renderer.shadowMap.enabled = previous.shadows
      renderer.shadowMap.type = previous.filter
    },
  }
}
