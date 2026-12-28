import { height, keyShadow, keyShare, railX } from './ceiling'
import { Group, MathUtils, Mesh, CircleGeometry, Quaternion, ShaderMaterial, SRGBColorSpace, Vector3, Vector4 } from 'three'
import { TABLE, type Snapshot } from '../contracts'

// A 40 mm ball can sit entirely within the key's shadow filter at the
// blade. Resolve only the near-field occlusion in the paddle's frame.
// The native engine owns distance, trajectory and the contact decision.
export function ballOcclusion(root: Group) {
  const point = new Vector3()
  const inverse = new Quaternion()
  const key = new Vector3(), fill = new Vector3()
  const contactZone = new Vector4()
  // Match the 48-sided rubber. Keep a tight physical bound even
  // during unlit ID and depth passes that replace the shader.
  const geometry = new CircleGeometry(1, 48).scale(0.0748, 0.0788, 1).translate(0, 0, 0.006)
  const material = new ShaderMaterial({
    uniforms: {
      contactZone: { value: contactZone }, centreHeight: { value: 0 }, linear: { value: false },
      key: { value: key }, fill: { value: fill }, keyGain: { value: 1 },
    },
    transparent: true, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    vertexShader: `
      uniform vec4 contactZone;
      varying vec2 radius;
      void main() {
        radius = (position.xy - contactZone.xy) / contactZone.z;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec3 key;
      uniform vec3 fill;
      uniform float keyGain;
      uniform float centreHeight;
      // Ray to the bank in paddle space. The finite bank width
      // broadens the silhouette with distance from the receiver.
      float bank(vec3 ray, vec3 toBall) {
        float reach = max(0., dot(toBall, ray));
        float miss = length(toBall - reach * ray);
        float soft = .003 + .30 * reach;
        return max(ray.z, 0.) * (1. - smoothstep(.02 - soft, .02 + soft, miss));
      }
      uniform bool linear;
      uniform vec4 contactZone;
      varying vec2 radius;
      void main() {
        // Project the solid angle of the sphere onto the normal of
        // the rubber. For a sphere entirely in front of a diffuse
        // receiver the blocked fraction is R² z / (z² + r²)^(3/2).
        float q = dot(radius, radius);
        if (q >= 1.) discard;
        float cosine = inversesqrt(1. + q * pow(contactZone.z / centreHeight, 2.));
        float weight = cosine * cosine * cosine * (1. - smoothstep(.49, 1., q));
        vec3 toBall = vec3(-radius * contactZone.z, centreHeight);
        float direct = keyGain * bank(key, toBall) + ${((1 - keyShare) / keyShare).toFixed(5)} * bank(fill, toBall);
        float depth = contactZone.w * (weight + direct * .68 * (1. - smoothstep(.64, 1., q)));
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
    material.uniforms.keyGain.value = renderer.shadowMap.enabled ? 1 - keyShadow : 1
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
        inverse.copy(contact.quaternion).invert()
        key.set(railX, height, 0).sub(paddle).normalize().applyQuaternion(inverse)
        fill.set(-railX, height, 0).sub(paddle).normalize().applyQuaternion(inverse)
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
