import { AthleteRoot, retarget } from './retarget'
import type { Side, StudioContext, StudioModule } from '../contracts'
import { body, kits } from './body'
import { head } from './head'
import { bindRig, sides } from './rig'
import { Surface } from './surface'
export type { AthleteBones, Joint } from './rig'

/** Neutral bind rig for external animation, modelling and validation. */
export function createAthlete(
  side: Side,
  quality: 'match' | 'compact' = 'match',
) {
  const root = new AthleteRoot()
  root.name = `athlete-${side}`
  const { bones, skeleton } = bindRig(root)
  const layer = () => new Surface(skeleton, quality === 'match' ? 24 : 16)
  const skin = layer(),
    jersey = layer(),
    shorts = layer(),
    shoes = layer(),
    hair = layer(),
    eyes = layer()
  body(skin, jersey, shorts, shoes, kits[side])
  head(skin, hair, eyes, kits[side])
  const meshes = {
    skin: skin.finish('skin', 0.54),
    jersey: jersey.finish('jersey', 0.77),
    shorts: shorts.finish('shorts', 0.83),
    shoes: shoes.finish('shoes', 0.62),
    hair: hair.finish('hair', 0.69),
    eyes: eyes.finish('eyes', 0.27),
  }
  meshes.jersey.userData.cloth = 'jersey'
  meshes.shorts.userData.cloth = 'shorts'
  root.add(...Object.values(meshes))
  let disposed = false
  function dispose() {
    if (disposed) return
    disposed = true
    root.follow = undefined
    root.removeFromParent()
    for (const m of Object.values(meshes)) {
      m.geometry.dispose()
      m.material.dispose()
    }
    skeleton.dispose()
  }
  return { root, bones, meshes, skeleton, dispose }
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
  const athletes = [createAthlete(0), createAthlete(1)] as const
  for (const [side, athlete] of athletes.entries()) {
    readyPose(athlete)
    athlete.root.rotation.y = side === 0 ? Math.PI : 0
    ctx.scene.add(athlete.root)
  }
  return {
    athletes,
    frame(state) {
      for (const side of [0, 1] as const) {
        const { root, bones } = athletes[side]
        root.position.copy(state.players[side].position)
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
