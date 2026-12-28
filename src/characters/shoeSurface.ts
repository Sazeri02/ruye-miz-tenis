import { Uint8BufferAttribute } from 'three'
import { Surface } from './surface'

// One skinned draw, including the existing socks and wristband. Keep the
// latter two on the original finish. Values are art direction, not scans.
const finishes = {
  rubber: [0.72, 0],
  foam: [0.83, 0],
  guard: [0.48, 0],
  mesh: [0.85, 1],
  lace: [0.79, 0],
  lining: [0.91, 0],
} as const
export type ShoeFinish = keyof typeof finishes

export class ShoeSurface extends Surface {
  private readonly pieces: { ids: Uint32Array; finish: ShoeFinish }[] = []

  piece(finish: ShoeFinish, ...args: Parameters<Surface['grid']>) {
    const { ids } = this.grid(...args)
    this.pieces.push({ ids, finish })
  }

  override geometry() {
    const g = super.geometry()
    const layer = new Uint8BufferAttribute(
      new Uint8Array(g.attributes.position.count * 2),
      2,
      true,
    )
    for (const { ids, finish } of this.pieces) {
      const [roughness, mesh] = finishes[finish]
      for (const i of ids) layer.setXY(i, roughness, mesh)
    }
    g.setAttribute('shoeFinish', layer)
    return g
  }

  finishShoes() {
    const shoes = this.finish('shoes', 0.62)
    const varying = /* glsl */ `
      varying vec2 vShoeFinish;
      varying vec2 vShoeKnit;
    `
    shoes.material.customProgramCacheKey = () => 'studio.footwear.v1'
    shoes.material.onBeforeCompile = (shader) => {
      shader.vertexShader =
        varying +
        'attribute vec2 shoeFinish;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          vShoeFinish = shoeFinish;
          // Follow the sole axis, turning down both sides of the upper.
          float x = abs(position.x) - 0.143;
          float across = x + clamp(x / 0.03, -1.0, 1.0) * (0.065 - position.y);
          vShoeKnit = vec2(position.z / 0.0034, across / 0.0032);
        `,
        )
      // Stagger small vent openings across the vamp and quarters in bind
      // space. Fade to their mean reflectance before they become subpixel.
      shader.fragmentShader =
        varying +
        shader.fragmentShader.replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `
          #include <roughnessmap_fragment>
          if (vShoeFinish.x > 0.0) roughnessFactor = vShoeFinish.x;
          vec2 cells = vShoeKnit;
          vec2 pixel = fwidth(cells);
          float fade = 1.0 - smoothstep(0.22, 0.56, max(pixel.x, pixel.y));
          cells.x += 0.5 * floor(cells.y);
          float vent = length((fract(cells) - 0.5) * vec2(0.86, 1.15));
          float shade = 1.0 - smoothstep(0.05, 0.31, vent);
          diffuseColor.rgb *= 1.0 - vShoeFinish.y * mix(0.065, 0.54 * shade, fade);
        `,
        )
    }
    return shoes
  }
}
