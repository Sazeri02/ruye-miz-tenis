import { MeshPhysicalMaterial } from 'three'
import { AthleteRoot, retarget } from './retarget'
import type { Side, StudioContext, StudioModule } from '../contracts'
import { body, kits } from './body'
import { gaze, blinkAt } from './gaze'
import { head } from './head'
import { bindRig, sides } from './rig'
import { Surface } from './surface'
import { ShoeSurface } from './shoeSurface'
import { finishesFor, type Finishes } from './finishes'
export type Detail = 'match' | 'compact'
export type { AthleteBones, Joint } from './rig'

/** Neutral bind rig for external animation, modelling and validation. */
export function createAthlete(
  side: Side,
  quality: Detail = 'match',
  materials?: Finishes,
) {
  const root = new AthleteRoot()
  root.name = `athlete-${side}`
  const { bones, skeleton, supportJoints } = bindRig(root)
  root.supportJoints = supportJoints
  root.gaze = gaze(bones.head)
  function model(detail: Detail) {
    const layer = (uv = false) =>
      new Surface(skeleton, detail === 'match' ? 24 : 16, uv)
    const skin = layer(),
      jersey = layer(true),
      shorts = layer(true),
      shoes = new ShoeSurface(skeleton, skin.detail),
      hair = layer(),
      eyes = layer()
    // Cloth samples the first six skin rings at either detail level.
    head(skin, hair, eyes, kits[side])
    body(skin, jersey, shorts, shoes, kits[side])
    return { skin, jersey, shorts, shoes, hair, eyes }
  }
  const { skin, jersey, shorts, shoes, hair, eyes } = model(quality)
  const finish = (kind: Parameters<Finishes['instantiate']>[0]) =>
    materials?.instantiate(kind, {
      vertexColors: true,
      uv: kind === 'textile',
      hairTangents: kind === 'hair',
    })
  const meshes = {
    skin: skin.finish('skin', 0.54, finish('skin')),
    jersey: jersey.finish('jersey', 0.77, finish('textile')),
    shorts: shorts.finish('shorts', 0.83, finish('textile')),
    shoes: shoes.finishShoes(),
    hair: hair.finish('hair', 0.69, finish('hair')),
    eyes: eyes.finish('eyes', 0.27, finish('eye')),
  }
  const groom =
    meshes.hair.material instanceof MeshPhysicalMaterial &&
    meshes.hair.material.anisotropy > 0
  if (groom) {
    hair.comb(meshes.hair.geometry)
    // Three r180 exposes program defines on the physical material at runtime.
    const material = meshes.hair.material
    if ('defines' in material && material.defines)
      Object.assign(material.defines, { STUDIO_HAIR_GUIDES: 1 })
  }
  meshes.hair.material.roughness = groom ? 0.65 : 0.73
  meshes.jersey.userData.cloth = 'jersey'
  meshes.shorts.userData.cloth = 'shorts'
  root.add(...Object.values(meshes))
  let disposed = false
  // Keep the garment topology stable for the lifetime of the cloth solver.
  // Swap buffers only. Rebinding a live skeleton would reset its inverse pose.
  const parts = ['skin', 'shoes', 'hair', 'eyes'] as const

  let alternate: Array<typeof meshes.skin.geometry> | undefined
  function setDetail(next: Detail) {
    if (disposed || next === quality) return
    if (!alternate) {
      const replacement = model(next)
      alternate = parts.map((name) => {
        const geometry = replacement[name].geometry()
        if (groom && name === 'hair') replacement.hair.comb(geometry)
        return geometry
      })
    }
    quality = next
    for (let i = 0; i < parts.length; i++) {
      const mesh = meshes[parts[i]]
      const old = mesh.geometry
      mesh.geometry = alternate[i]
      alternate[i] = old
      if (mesh.boundingBox) mesh.computeBoundingBox()
      if (mesh.boundingSphere) mesh.computeBoundingSphere()
    }
  }
  function dispose() {
    if (disposed) return
    disposed = true
    root.supportJoints = undefined
    root.follow = undefined
    root.gaze = undefined
    root.removeFromParent()
    for (const m of Object.values(meshes)) {
      m.geometry.dispose()
      m.material.dispose()
    }
    if (alternate) for (const g of alternate) g.dispose()
    skeleton.dispose()
  }
  return {
    root,
    bones,
    meshes,
    skeleton,
    dispose,
    setDetail,
    get detail() {
      return quality
    },
  }
}
export type Athlete = ReturnType<typeof createAthlete>

/** Fallback ready stance applied only at creation. Animation owns subsequent rotations. */
export function readyPose({ bones: b }: Athlete) {
  b.hips.position.y = 0.80013
  b.spine.rotation.x = 0.28
  b.chest.rotation.x = 0.12
  b.head.rotation.x = -0.32
  for (const side of sides) {
    const s = side === 'left' ? 1 : -1
    b[`${side}UpperLeg`].rotation.set(-0.54, 0, s * 0.2)
    b[`${side}LowerLeg`].rotation.x = 0.98
    b[`${side}Foot`].quaternion
      .copy(b[`${side}UpperLeg`].quaternion)
      .multiply(b[`${side}LowerLeg`].quaternion)
      .invert()
    b[`${side}UpperArm`].rotation.set(-0.67, 0, s * 0.17)
    b[`${side}LowerArm`].rotation.set(-1.08, -s * 0.27, 0, 'YXZ')
  }
}

export interface CharacterModule extends StudioModule {
  athletes: readonly [Athlete, Athlete]
}
export function createModule(ctx: StudioContext): CharacterModule {
  const width = ctx.canvas?.clientWidth
  const initial = width && width < 768 ? 'compact' : 'match'
  const materials = finishesFor(ctx.scene)
  const athletes = [
    createAthlete(0, initial, materials),
    createAthlete(1, initial, materials),
  ] as const
  for (const [side, athlete] of athletes.entries()) {
    readyPose(athlete)
    athlete.root.rotation.y = side === 0 ? Math.PI : 0
    ctx.scene.add(athlete.root)
  }
  let pointTick = -Infinity
  return {
    athletes,
    event(e) {
      if (e.kind === 'point') pointTick = e.tick
    },
    resize(width) {
      // Hysteresis prevents repeated buffer changes near the breakpoint.
      if (width <= 0 || (width > 735 && width < 800)) return
      for (const athlete of athletes)
        athlete.setDetail(width < 768 ? 'compact' : 'match')
    },
    frame(state) {
      for (const side of [0, 1] as const) {
        const { root, bones } = athletes[side]
        root.position.copy(state.players[side].position)
        root.gaze?.close(blinkAt(state.tick, side, state.phase, pointTick))
        root.gaze?.aim(
          state.phase === 'rally' || state.phase === 'ready'
            ? state.ball?.position
            : undefined,
        )
        if (!root.follow) {
          const source = ctx.scene.getObjectByName('studio.animation.' + side)
          if (source) root.follow = retarget(source, bones)
        }
      }
    },
    dispose() {
      for (const athlete of athletes) athlete.dispose()
    },
  }
}
