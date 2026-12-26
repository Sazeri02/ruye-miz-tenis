import { BufferAttribute, BufferGeometry, Group, Mesh, ShaderMaterial } from 'three'
import { TABLE, type Snapshot } from '../contracts'

// Each receiver gets one quad. Restrict its geometry to the actual surface so
// a grazing ball cannot leave a floating halo past the edge of the table.
export function contactShadows(parent: Group) {
  const geometry = new BufferGeometry()
  const positions = new BufferAttribute(new Float32Array(36), 3)
  const profile = new BufferAttribute(new Float32Array(36), 3)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('profile', profile)
  geometry.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11])
  const material = new ShaderMaterial({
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
      varying vec3 vProfile;
      void main() {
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

  return {
    frame(state: Snapshot) {
      const { x, y, z } = state.ball.position
      const table = Math.abs(x) <= TABLE.width / 2 && Math.abs(z) <= TABLE.length / 2 && y >= TABLE.height
      const gap = Math.max(0, y - TABLE.ballRadius - (table ? TABLE.height : 0))
      const radius = TABLE.ballRadius * 1.45 + gap * 0.21
      quad(0, x, z, radius, radius, 0.51 / (1 + gap * 18), table)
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
