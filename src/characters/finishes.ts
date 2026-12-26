import type { MeshStandardMaterial, Scene } from 'three'

type Finish = 'skin' | 'hair' | 'eye' | 'textile'
export interface Finishes {
  instantiate(
    kind: Finish,
    options: { uv: boolean; vertexColors: boolean; hairTangents?: boolean },
  ): MeshStandardMaterial
}
interface Peer {
  materialsFor?(scene: Scene): Finishes
}

/** The architecture host installs the optional material library before the
 * athletes. A partial checkout and a standalone rig use local PBR materials. */
export function finishesFor(scene: Scene): Finishes | undefined {
  const peer = Object.values(
    import.meta.glob<Peer>('../materials/index.ts', { eager: true }),
  )[0]
  if (!peer?.materialsFor) return
  try {
    const library = peer.materialsFor(scene)
    return typeof library.instantiate === 'function' ? library : undefined
  } catch (error) {
    if (
      error instanceof Error &&
      error.message.startsWith('Initialize the materials module')
    )
      return
    throw error
  }
}
