import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, MathUtils, Mesh, ShaderMaterial } from 'three'
import { TABLE, type Snapshot } from '../contracts'

// Each receiver gets one quad. Restrict its geometry to the actual surface so
// a grazing ball cannot leave a floating halo past the edge of the table.
export function contactShadows(parent: Group) {
  const geometry = new BufferGeometry()
  const positions = new BufferAttribute(new Float32Array(60), 3).setUsage(DynamicDrawUsage)
  const profile = new BufferAttribute(new Float32Array(60), 3).setUsage(DynamicDrawUsage)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('profile', profile)
  const indices = []
  for (let i = 0; i < positions.count; i += 4) {
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  geometry.setIndex(indices)
  const material = new ShaderMaterial({
    uniforms: { tableScale: { value: [TABLE.width / 2 + 0.45, TABLE.length / 2 + 0.5] } },
    transparent: true, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: `
      attribute vec3 profile;
      varying vec3 vProfile;
      void main() {
        vProfile = profile;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec2 tableScale;
      varying vec3 vProfile;
      void main() {
        // Negative opacity selects the static, broad rectangular table penumbra.
        if (vProfile.z < 0.) {
          vec2 distanceOutside = abs(vProfile.xy) * tableScale - tableScale + vec2(.49, .58);
          float sdf = length(max(distanceOutside, 0.)) + min(max(distanceOutside.x, distanceOutside.y), 0.);
          float edge = 1. - smoothstep(-.28, .48, sdf);
          gl_FragColor = vec4(0., 0., 0., -vProfile.z * edge);
          return;
        }
        float r2 = dot(vProfile.xy, vProfile.xy);
        float fade = max(0., 1. - r2);
        gl_FragColor = vec4(0., 0., 0., fade * fade * vProfile.z);
      }`,
  })
  const shadows = new Mesh(geometry, material)
  shadows.name = 'Contact shadows'
  shadows.frustumCulled = false
  shadows.visible = false
  shadows.renderOrder = -1
  parent.add(shadows)

  function quad(index: number, x: number, z: number, rx: number, rz: number,
    opacity: number, table = false) {
    const y = table ? TABLE.height : 0
    const boundX = table ? TABLE.width / 2 : Infinity
    const boundZ = table ? TABLE.length / 2 : Infinity
    for (let i = 0; i < 4; i++) {
      const px = Math.min(boundX, Math.max(-boundX, x + (i > 1 ? rx : -rx)))
      const pz = Math.min(boundZ, Math.max(-boundZ, z + (i === 1 || i === 2 ? rz : -rz)))
      positions.setXYZ(index + i, px, y + 0.0005, pz)
      profile.setXYZ(index + i, (px - x) / rx, (pz - z) / rz, opacity)
    }
  }

  // Soft occlusion from the entire overhead grid. On desktop the key map
  // already blocks part of the light. Keep only the ambient component there.
  return {
    setMapped(mapped: boolean) {
      quad(12, 0, 0, TABLE.width / 2 + 0.45, TABLE.length / 2 + 0.5, mapped ? -0.125 : -0.29)
      profile.needsUpdate = true
    },
    frame(state: Snapshot) {
      const { x, y, z } = state.ball.position
      // Continue clipping the full footprint after the centre crosses the line.
      // Fade the floor receiver in independently as the table stops occluding it.
      const gap = Math.max(0, y - TABLE.ballRadius - TABLE.height)
      const radius = TABLE.ballRadius * 1.45 + gap * 0.21
      const above = MathUtils.smoothstep(y, TABLE.height, TABLE.height + TABLE.ballRadius)
      quad(0, x, z, radius, radius, above * 0.51 / (1 + gap * 18), true)
      const outside = Math.max(Math.abs(x) - TABLE.width / 2, Math.abs(z) - TABLE.length / 2)
      const exposed = 1 - above * (1 - MathUtils.smoothstep(outside, -radius, radius))
      const floorGap = Math.max(0, y - TABLE.ballRadius)
      const floorRadius = TABLE.ballRadius * 1.45 + floorGap * 0.21
      quad(16, x, z, floorRadius, floorRadius, exposed * 0.51 / (1 + floorGap * 18))
      // The snapshot exposes player roots. Use a broad ambient occlusion
      // footprint and leave individual foot silhouettes to the shadow map.
      for (let i = 0; i < 2; i++) {
        const root = state.players[i].position
        quad(4 + i * 4, root.x, root.z, 0.63, 0.34, 0.24 * Math.exp(-6 * Math.max(0, root.y)))
      }
      positions.needsUpdate = profile.needsUpdate = true
      shadows.visible = true
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
