import { Group, MathUtils, Mesh, PlaneGeometry, Quaternion, ShaderMaterial, SRGBColorSpace, Vector3, Vector4 } from 'three'
import { TABLE, type Snapshot } from '../contracts'

// A 40 mm ball can sit entirely within the key's shadow filter at the
// blade. Resolve only the near-field occlusion in the paddle's frame.
// The native engine owns distance, trajectory and the contact decision.
export function ballOcclusion(root: Group) {
  const point = new Vector3()
  const inverse = new Quaternion()
  const contactZone = new Vector4()
  const geometry = new PlaneGeometry(2, 2)
  const material = new ShaderMaterial({
    uniforms: { contactZone: { value: contactZone }, centreHeight: { value: 0 }, linear: { value: false } },
    transparent: true, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: `
      uniform vec4 contactZone;
      varying vec2 radius;
      varying vec2 blade;
      void main() {
        radius = position.xy;
        blade = contactZone.xy + contactZone.z * radius;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(blade, .006, 1.);
      }`,
    fragmentShader: `
      uniform float centreHeight;
      uniform bool linear;
      uniform vec4 contactZone;
      varying vec2 radius;
      varying vec2 blade;
      void main() {
        vec2 edge = blade / vec2(.0745, .0785);
        if (dot(edge, edge) > 1.) discard;
        // Project the solid angle of the sphere onto the normal of
        // the rubber. For a sphere entirely in front of a diffuse
        // receiver the blocked fraction is R² z / (z² + r²)^(3/2).
        float q = dot(radius, radius);
        float cosine = inversesqrt(1. + q * pow(contactZone.z / centreHeight, 2.));
        float weight = cosine * cosine * cosine * (1. - smoothstep(.49, 1., q));
        float depth = contactZone.w * weight;
        // The optics pass blends radiance before tone mapping and output
        // transfer. Match the direct path on the red midtone of the sheet.
        if (linear) depth = 1. - pow(1. - depth, 1.8);
        gl_FragColor = vec4(0., 0., 0., depth);
      }`,
  })
  const contact = new Mesh(geometry, material)
  contact.name = 'Ball on rubber'
  contact.visible = false
  contact.onBeforeRender = renderer => {
    const target = renderer.getRenderTarget()
    material.uniforms.linear.value = !!target && target.texture.colorSpace !== SRGBColorSpace
  }
  root.add(contact)
  return {
    frame({ players, ball }: Snapshot) {
      contact.visible = false
      for (const { paddle, rotation } of players) {
        if (!paddle || !rotation) continue
        point.copy(ball.position).sub(paddle)
        if (point.lengthSq() > 0.045) continue
        point.applyQuaternion(inverse.copy(rotation).normalize().invert())
        const gap = Math.abs(point.z) - 0.006 - TABLE.ballRadius
        if (gap >= 0.10 || gap < -TABLE.ballRadius) continue
        const h = Math.max(0, gap)
        const radius = 0.058 + 0.72 * h
        if (point.x * point.x + point.y * point.y >= (0.079 + radius) ** 2) continue
        const fade = 1 - MathUtils.smoothstep(h, 0.05, 0.10)
        const distance = TABLE.ballRadius + h
        material.uniforms.centreHeight.value = distance
        const depth = 0.44 * fade * (TABLE.ballRadius / distance) ** 2
        contact.position.copy(paddle)
        contact.quaternion.copy(rotation).normalize()
        if (point.z < 0) contact.rotateY(Math.PI)
        contactZone.set(point.z < 0 ? -point.x : point.x, point.y, radius, depth)
        contact.visible = true
        break
      }
    },
    dispose() {
      material.dispose()
      geometry.dispose()
    },
  }
}
