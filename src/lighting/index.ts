import { ballOcclusion } from './impact'
import { courtReflections } from './reflections'
import { lightGallery } from './gallery'
import {
  Color, Group, HemisphereLight, LightProbe, NeutralToneMapping, PCFShadowMap, SpotLight, SRGBColorSpace, Vector3,
} from 'three'
import { TABLE, type StudioContext, type StudioModule } from '../contracts'
import { ceilingProbe, fillColor, hangCeiling, height, keyColor, keyShadow, keyShare, railX, warmWash } from './ceiling'
import { venuePalette } from './palette'
import { contactShadows } from './contacts'

export type LightingQuality = 'low' | 'medium' | 'high'

/** Attach once to the app scene. A narrow viewport gets contact shadows only. */
export function createModule(ctx: StudioContext): StudioModule {
  // Honour the same explicit launch profile as the renderer. With no
  // override the app can still move between CSS tiers during a match.
  const search = ctx.canvas.ownerDocument?.defaultView?.location.search ?? ''
  const tier = new URLSearchParams(search).get('render')
  return createLighting(ctx, tier === 'low' || tier === 'medium' || tier === 'high' ? tier : undefined)
}

/** Supply a fixed tier for managed quality profiles, or omit it to follow CSS width. */
export function createLighting({ scene, renderer, canvas }: StudioContext, fixed?: LightingQuality): StudioModule {
  const palette = venuePalette(scene)
  const rig = new Group()
  rig.name = 'Tournament lighting'
  const wash = palette.ribbon
  // Keep the court white balance fixed. Only the outward-facing floods
  // follow the installed ribbon and the two venues' seating palettes.
  const cool = wash && wash.color.b > wash.color.r
  const washColor = cool ? 0xe1efff : warmWash
  const releaseCeiling = hangCeiling(rig, !!wash, washColor)
  const releaseGallery = wash ? lightGallery(scene, cool ? 0.4 : 1.06, washColor) : undefined
  const contacts = contactShadows(rig, scene, palette.floor)
  const impact = ballOcclusion(rig)
  const previous = {
    mapping: renderer.toneMapping, exposure: renderer.toneMappingExposure,
    output: renderer.outputColorSpace, shadows: renderer.shadowMap.enabled,
    filter: renderer.shadowMap.type,
  }
  renderer.outputColorSpace = SRGBColorSpace
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 0.89
  renderer.shadowMap.type = PCFShadowMap

  // Aggregate the long banks into two cones. The second bank opens the
  // shadows without requiring a second shadow-map pass.
  // Compensate for the longer throw while keeping both service lanes
  // inside the flat part of the cones. This is a render calibration.
  const power = 170
  const keyPower = power * keyShare
  const fillPower = power * (1 - keyShare)
  // Diffuse return from the gallery. In Three's convolved SH basis this
  // evaluates to 0.01 + .42 (1 - y²) + .09 x, for a unit world normal.
  // The small lift keeps the lobe nonnegative at grazing incidence. Boards
  // get the strongest return, with no extra specular stripe across the floor.
  const gallery = new LightProbe()
  gallery.name = 'Gallery return'
  const tint = new Vector3().fromArray(new Color(0xfff6ee).toArray())
  const c = gallery.sh.coefficients
  c[0].copy(tint).multiplyScalar((0.01 + 0.42 * 2 / 3) / 0.886227)
  c[3].copy(tint).multiplyScalar(0.09 / 1.023328)
  c[6].copy(tint).multiplyScalar(0.21 / 0.743125)
  c[8].copy(tint).multiplyScalar(0.21 / 0.429043)
  const baseReturn = gallery.sh.clone()
  const zenith = new Vector3().fromArray(new Color(0xeff6ff).toArray())
  const key = new SpotLight(keyColor, keyPower, 18, 0.75, 0.44, 2)
  const fill = new SpotLight(fillColor, fillPower, 18, 0.78, 0.44, 2)
  key.name = 'Court key'
  fill.name = 'Court fill'
  key.position.set(railX, height, 0)
  fill.position.set(-railX, height, 0)
  key.target.position.y = fill.target.position.y = TABLE.height
  key.shadow.camera.near = 3
  key.shadow.camera.far = 18
  // Keep the broad floor component in the contact pass. A concentrated
  // depth silhouette alone gives the banks a hard point-source edge.
  key.shadow.intensity = keyShadow
  // Warm return from the matte boards fills the shadowed half of faces
  // without changing upward-facing paint. Mix the same absolute contribution
  // into the fallback, which also replaces the overhead probe.
  const boardReturn = new Color(0xfff4e9).multiplyScalar(0.56 * 1.12)
  const sky = new HemisphereLight()
  rig.add(key, key.target, fill, fill.target, sky, gallery)
  scene.add(rig)
  let disposed = false
  let tier: LightingQuality | undefined
  let probe: ReturnType<typeof ceilingProbe> | null = null

  const releaseReflections = courtReflections(scene, () => probe)

  function releaseProbe() {
    if (probe && scene.environment === probe) scene.environment = null
    probe?.dispose()
    probe = null
  }

  function syncShadows() {
    // A runtime budget change can disable rendering of the key map without
    // changing viewport size. A casting light would still sample stale depth.
    const enabled = renderer.shadowMap.enabled
    if (enabled === key.castShadow) return
    if (!enabled) {
      key.shadow.map?.dispose()
      key.shadow.map = null
    }
    key.castShadow = enabled
    contacts.setMapped(enabled)
  }

  function resize(width: number) {
    const quality = fixed ?? (width < 720 ? 'low' : width < 1280 ? 'medium' : 'high')
    if (disposed || tier === quality || width <= 0) return
    tier = quality
    // Three r180 allocates a new shadow texture only if the old one is null.
    key.shadow.map?.dispose()
    key.shadow.map = null
    const size = Math.min(renderer.capabilities.maxTextureSize, quality === 'high' ? 2048 : 1024)
    key.shadow.mapSize.set(size, size)
    // Spot depth is perspective. Convert a fraction of a shadow texel
    // at court centre to depth bias using d(depth)/d(distance). Higher
    // tiers can seat the contact closer without changing its filter width.
    const { near, far } = key.shadow.camera
    const distance = key.position.length()
    const texel = 2 * distance * Math.tan(key.angle * key.shadow.focus) / size
    const depthSlope = near * far / ((far - near) * distance * distance)
    key.shadow.bias = -Math.min(0.0012, 0.05 * texel) * depthSlope
    key.shadow.normalBias = Math.min(0.003, 0.12 * texel)
    key.shadow.radius = 0.057 / texel
    renderer.shadowMap.enabled = key.castShadow = quality !== 'low'
    contacts.setMapped(key.castShadow)

    releaseProbe()
    if (!scene.environment && quality !== 'low' && renderer.extensions.has('EXT_color_buffer_float')) {
      probe = ceilingProbe(quality === 'high' ? 256 : 128, palette)
      scene.environment = probe
    }
    // Without the probe use a falloff between a line and a point source.
    // Anchor both at 6 m so a profile switch keeps the same reference
    // exposure, while the floor retains some of the missing indirect light.
    const decay = scene.environment ? 2 : 1.3
    const scale = 6 ** (decay - 2)
    key.decay = fill.decay = decay
    key.intensity = keyPower * scale
    fill.intensity = fillPower * scale
    // Replace lost indirect light even on wide displays lacking HDR support.
    sky.color.setHex(scene.environment ? 0xe0eeff : 0xeff6ff)
    // A single bright hemisphere wrapped the replacement roof light onto
    // cheeks and jersey fronts. Put it into a narrow (1 + y)² lobe instead,
    // leaving the same contribution at the zenith and zero at the floor.
    sky.intensity = 1.12
    gallery.sh.copy(baseReturn)
    if (!scene.environment) {
      // The floor lobe also contributes at the horizon. Reduce the
      // gallery term there so the two returns do not stack on cheeks.
      const returnLight = new Vector3().fromArray(palette.bounce.toArray())
      const ground = 0.16
      const horizontal = 0.45 - 0.72 * ground * returnLight.y / (0.42 * tint.y)
      gallery.sh.scale(horizontal)
      // Preserve the small isotropic offset at both poles.
      c[0].addScaledVector(tint, (0.45 - horizontal) * 0.01 / 0.886227)
      const overhead = (2.64 - sky.intensity) / 4
      c[0].addScaledVector(zenith, overhead * 4 / 3 / 0.886227)
      c[1].addScaledVector(zenith, overhead * 2 / 1.023328)
      c[6].addScaledVector(zenith, -overhead / 2 / 0.743125)
      c[8].addScaledVector(zenith, -overhead / 2 / 0.429043)
      // On skin facing the floor, replace the indirect light normally
      // returned by the HDR probe. A (1 - y)² lobe leaves paint unchanged.
      c[0].addScaledVector(returnLight, ground * 4 / 3 / 0.886227)
      c[1].addScaledVector(returnLight, -ground * 2 / 1.023328)
      c[6].addScaledVector(returnLight, -ground / 2 / 0.743125)
      c[8].addScaledVector(returnLight, -ground / 2 / 0.429043)
    }
    sky.groundColor.copy(boardReturn).multiplyScalar(1 / sky.intensity)
      .add(palette.bounce.clone().multiplyScalar(1.04))
  }
  // WebGL handles belong to a single context. Dispose while Three still
  // references the lost context. CPU-side geometry, materials and probe pixels
  // survive and Three uploads them again on the first restored frame.
  function lost() {
    key.shadow.map?.dispose()
    key.shadow.map = null
    contacts.dispose()
    impact.dispose()
    releaseCeiling()
    probe?.dispose()
  }
  canvas.addEventListener?.('webglcontextlost', lost)
  resize(canvas.clientWidth || canvas.width || 1)
  return {
    resize,
    frame(state) {
      if (disposed) return
      syncShadows()
      contacts.frame(state)
      impact.frame(state)
    },
    dispose() {
      if (disposed) return
      disposed = true
      canvas.removeEventListener?.('webglcontextlost', lost)
      rig.removeFromParent()
      key.dispose()
      fill.dispose()
      gallery.dispose()
      releaseReflections()
      releaseGallery?.()
      contacts.dispose()
      impact.dispose()
      releaseCeiling()
      releaseProbe()
      renderer.toneMapping = previous.mapping
      renderer.toneMappingExposure = previous.exposure
      renderer.outputColorSpace = previous.output
      renderer.shadowMap.enabled = previous.shadows
      renderer.shadowMap.type = previous.filter
    },
  }
}
