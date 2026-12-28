import {
  BufferAttribute, BufferGeometry, type Color, DynamicDrawUsage, Group, MathUtils, Mesh,
  type Object3D, ShaderMaterial, SRGBColorSpace,
} from 'three'
import { bankSpread, height, keyShare, railX } from './ceiling'
import { bladeContacts } from './blades'
import { soleContacts } from './soles'
import { tablePads } from './tablePads'
import { TABLE, type Snapshot, type Vec3 } from '../contracts'

// Each receiver gets one quad. Restrict its geometry to the actual surface so
// a grazing ball cannot leave a floating halo past the edge of the table.
export function contactShadows(parent: Group, scene: Object3D = parent, floor?: Color) {
  const feet = soleContacts()
  const blades = bladeContacts()
  const geometry = new BufferGeometry()
  const positions = new BufferAttribute(new Float32Array(23 * 4 * 3), 3).setUsage(DynamicDrawUsage)
  const profile = new BufferAttribute(new Float32Array(23 * 4 * 3), 3).setUsage(DynamicDrawUsage)
  geometry.setAttribute('position', positions)
  geometry.setAttribute('profile', profile)
  const indices = []
  for (let i = 0; i < positions.count; i += 4) {
    indices.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  geometry.setIndex(indices)
  const throwRatio = TABLE.height / (height - TABLE.height)
  const material = new ShaderMaterial({
    uniforms: {
      linearTarget: { value: false },
      // Neutral's quadratic toe largely cancels the display transfer on
      // dark mats. Estimate that range once from the mounted linear tint.
      floorTransfer: { value: floor ? MathUtils.smoothstep(Math.max(floor.r, floor.g, floor.b), 0.07, 0.20) : 1 },
      halfTable: { value: [TABLE.width / 2, TABLE.length / 2] },
      projection: { value: [
        1 + throwRatio, railX * throwRatio, bankSpread.x * throwRatio, bankSpread.z * throwRatio,
      ] },
      keyShare: { value: keyShare },
      pads: { value: tablePads(scene) },
      soles: { value: feet.soles },
      solePlanes: { value: feet.solePlanes },
      pivot: { value: feet.pivot },
      bodies: { value: [...feet.bodies, ...feet.calves] },
      calfAxes: { value: feet.calfAxes },
      patches: { value: [...blades.patches, ...feet.palms] },
      axes: { value: [...blades.axes, ...feet.axes] },
    },
    transparent: true, depthWrite: false, toneMapped: false,
    // Half a pixel of depth slope covers MSAA samples without pulling a
    // full row of floor shading over the boots at grazing camera angles.
    polygonOffset: true, polygonOffsetFactor: -0.5, polygonOffsetUnits: -1,
    vertexShader: `
      attribute vec3 profile;
      uniform vec4 soles[4];
      uniform vec4 solePlanes[4];
      uniform vec4 pivot;
      uniform vec4 bodies[8];
      uniform vec4 calfAxes[4];
      uniform vec4 patches[6];
      uniform vec4 axes[6];
      uniform vec2 halfTable;
      varying vec3 vProfile;
      varying vec3 vSurface;
      varying vec4 vRubber;
      void main() {
        vProfile = profile;
        // Non-sole primitives lie outside the support of the rubber lobe.
        vRubber = vec4(2., 0., 0., 0.);
        vec3 local = position;
        if (profile.z >= 13.) {
          int i = int(profile.z) - 13;
          vec4 ellipse = patches[i];
          vec4 axis = axes[i];
          local.xz = clamp(ellipse.xy + profile.xy * ellipse.z, -halfTable, halfTable);
          vec2 d = local.xz - ellipse.xy;
          vProfile = vec3(dot(d, axis.xy), dot(d, axis.zw), ellipse.w);
        } else if (profile.z >= 9.) {
          int i = int(profile.z) - 9;
          vec4 calf = bodies[i + 4];
          vec4 axis = calfAxes[i];
          local.xz = calf.xy + (axis.xy * position.x + axis.zw * position.z) * step(0.0001, calf.z);
          vProfile.z = calf.w;
        } else if (profile.z >= 5.) {
          vec4 body = bodies[int(profile.z) - 5];
          local.xz = body.xy + position.xz * body.z;
          vProfile.z = body.w;
        } else if (profile.z >= 1.) {
          int index = int(profile.z) - 1;
          vec4 sole = soles[index];
          float weight = length(sole.zw);
          vec2 forward = sole.zw / max(weight, 0.0001);
          vec2 right = vec2(forward.y, -forward.x);
          // Narrow the soft penumbra within the full quad so the raised
          // end of the projected sole still has room to fade out.
          vProfile.y /= 1. - .39 * pivot[index];
          vec2 offset = position.xz * (1.45 - .45 * weight);
          local.xz = sole.xy + right * offset.x + forward * offset.y;
          vProfile.z = weight * 0.50;
          // Projected right and forward are not perpendicular when the
          // foot rolls and pitches together. Invert the two axes in the
          // horizontal frame above, limiting the gain for end-on poses.
          vec4 plane = solePlanes[index];
          float run = sqrt(max(.16, 1. - plane.z * plane.z));
          float area = sqrt(max(.16, 1. - dot(plane.yz, plane.yz)));
          vec2 shoe;
          shoe.x = offset.x * run / area;
          shoe.y = (offset.y + shoe.x * plane.y * plane.z / run) / run + plane.w;
          vRubber = vec4(shoe / vec2(.049, .123), plane.x, dot(shoe, plane.yz));
        }
        vSurface = local;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(local, 1.);
      }`,
    fragmentShader: `
      uniform vec4 projection;
      uniform float keyShare;
      uniform vec3 pads;
      uniform vec2 halfTable;
      uniform bool linearTarget;
      uniform float floorTransfer;
      varying vec3 vProfile;
      varying vec3 vSurface;
      varying vec4 vRubber;
      // Direct presentation blends after the sRGB transfer. A linear
      // intermediate requires greater attenuation before the final pass.
      float opacity(float alpha) {
        if (!linearTarget) return alpha;
        float t = 1. - alpha;
        if (vSurface.y < .5) {
          t = mix(t, t * t, floorTransfer);
        } else {
          t *= t;
          // The white edge paint reaches the shoulder of the tone curve.
          vec2 edge = halfTable - abs(vSurface.xz);
          float paint = 1. - smoothstep(.018, .022, min(edge.x, edge.y));
          t = mix(t, t * t, paint);
        }
        return 1. - t;
      }
      void main() {
        // Negative opacity selects the static, broad rectangular table penumbra.
        if (vProfile.z < 0.) {
          vec2 distanceOutside = abs(vSurface.xz) - halfTable + vec2(.04, .08);
          float sdf = length(max(distanceOutside, 0.)) + min(max(distanceOutside.x, distanceOutside.y), 0.);
          float edge = 1. - smoothstep(-.28, .48, sdf);
          // The two overhead banks project the deck towards opposite
          // sidelines. Approximate lens spread along the long and short
          // axes independently, preserving a broad ambient component.
          vec2 slab = halfTable * projection.x;
          vec2 dx = abs(vSurface.x + vec2(projection.y, -projection.y)) - slab.x;
          vec2 across = 1. - smoothstep(vec2(-projection.z), vec2(projection.z), dx);
          float along = 1. - smoothstep(-projection.w, projection.w, abs(vSurface.z) - slab.y);
          float banks = mix(across.y, across.x, keyShare) * along;
          float shade = -vProfile.z * mix(edge, banks, .42);
          // The grain texture darkens the diffuse floor. Block the
          // remaining grazing reflection right at the rubber perimeter.
          if (pads.z > 0.) {
            float gap = length(abs(vSurface.xz) - pads.xy) - pads.z;
            float seal = 1. - smoothstep(-.006, .036, gap);
            shade += (1. - shade) * .44 * seal;
          }
          gl_FragColor = vec4(0., 0., 0., opacity(shade));
          return;
        }
        float r2 = dot(vProfile.xy, vProfile.xy);
        float fade = max(0., 1. - r2);
        float alpha = fade * fade * vProfile.z;
        float soleR2 = dot(vRubber.xy, vRubber.xy);
        if (soleR2 < 1.65 * 1.65) {
          // The bind mesh widens toward the forefoot. Relax the taper
          // through the softer outer fringe to avoid a pointed heel.
          float taper = .26 * clamp(vRubber.y, -1., 1.) * (1. - smoothstep(.9, 2.5, soleR2));
          float r = length(vec2(vRubber.x / (1. + taper), vRubber.y));
          // Stop extrapolating height at the perimeter. Otherwise the
          // tilted plane would cross the floor even after the foot lifts.
          float edge = 1. / max(1., r);
          // The character mesh raises the toe by 9 mm at its tip.
          float curl = .009 * pow(max(0., vRubber.y * edge), 7.);
          float gap = max(0., vRubber.z + vRubber.w * edge + curl);
          float core = (1. - smoothstep(.72, 1.65, r)) * exp(-55. * gap);
          alpha += (1. - alpha) * .55 * core;
        }
        gl_FragColor = vec4(0., 0., 0., opacity(alpha));
      }`,
  })
  const shadows = new Mesh(geometry, material)
  shadows.name = 'Contact shadows'
  shadows.frustumCulled = false
  shadows.visible = false
  shadows.renderOrder = -1
  shadows.onBeforeRender = (renderer, scene) => {
    feet.sample(scene, hasMap)
    const target = renderer.getRenderTarget()
    material.uniforms.linearTarget.value = !!target && target.texture.colorSpace !== SRGBColorSpace
  }
  parent.add(shadows)

  function quad(index: number, x: number, z: number, rx: number, rz: number,
    opacity: number, table = false) {
    const y = table ? TABLE.height + 0.0005 : 0
    const boundX = table ? TABLE.width / 2 : Infinity
    const boundZ = table ? TABLE.length / 2 : Infinity
    for (let i = 0; i < 4; i++) {
      const px = Math.min(boundX, Math.max(-boundX, x + (i > 1 ? rx : -rx)))
      const pz = Math.min(boundZ, Math.max(-boundZ, z + (i === 1 || i === 2 ? rz : -rz)))
      positions.setXYZ(index + i, px, y, pz)
      profile.setXYZ(index + i, (px - x) / rx, (pz - z) / rz, opacity)
    }
  }

  // Four sole receivers use local axes. An unbound foot collapses its quad.
  for (let i = 0; i < 4; i++) quad(20 + 4 * i, 0, 0, 0.135, 0.225, i + 1)

  // Blade and hand contacts follow the final pose independently. The vertex
  // shader clips its receiver and recomputes UVs at the clipped locations.
  for (let i = 0; i < 6; i++) quad(36 + 4 * i, 0, 0, 0.5, 0.5, i + 13, true)

  // Broad indirect shading survives the narrower mapped silhouette.
  // Missing joints collapse their quads without another draw.
  for (let i = 0; i < 4; i++) quad(60 + 4 * i, 0, 0, 0.69, 0.44, i + 5)

  for (let i = 0; i < 4; i++) quad(76 + 4 * i, 0, 0, 1, 1, i + 9)

  // Only the first five quads move in CPU space. The other quads track
  // the final pose via uniforms, including when a snapshot repeats.
  const previous = new Float64Array(9).fill(NaN)
  function changed(offset: number, { x, y, z }: Vec3) {
    if (previous[offset] === x && previous[offset + 1] === y && previous[offset + 2] === z) return false
    previous[offset] = x
    previous[offset + 1] = y
    previous[offset + 2] = z
    return true
  }

  function upload(attribute: BufferAttribute) {
    // Multiple simulation frames may precede a single presentation.
    if (attribute.updateRanges.length === 0) attribute.addUpdateRange(0, 5 * 4 * 3)
    attribute.needsUpdate = true
  }

  let hasMap = false
  // The two light banks subtend a larger angle along the playing axis.
  // With no depth map, include the direct-light penumbra. The quadratic
  // term limits distant attribution as the illuminated area expands.
  const spreadX = railX / (height - TABLE.height)
  const spreadZ = 0.39
  // At broadcast scale the wider PCF kernel filters away most of the
  // 40 mm sphere. Keep its near-field penumbra on both render paths.
  const strength = (gap: number) => 0.51 / (1 + gap * (hasMap ? 8 : 6) + gap * gap * 44)

  // Soft occlusion from the entire overhead grid. On desktop the key map
  // already blocks part of the light. Keep only the ambient component there.
  return {
    setMapped(mapped: boolean) {
      hasMap = mapped
      previous[0] = NaN
      // A real depth pass already accounts for the shadow of the key.
      material.uniforms.keyShare.value = mapped ? 0.38 : keyShare
      geometry.setDrawRange(0, indices.length)
      quad(12, 0, 0, TABLE.width / 2 + 0.49, TABLE.length / 2 + 0.75, mapped ? -0.236 : -0.29)
      upload(profile)
    },
    frame(state: Snapshot) {
      blades.sample(state.players[0], 0, hasMap)
      blades.sample(state.players[1], 1, hasMap)
      const ballChanged = changed(0, state.ball.position)
      const nearChanged = changed(3, state.players[0].position)
      const farChanged = changed(6, state.players[1].position)
      if (!ballChanged && !nearChanged && !farChanged) return
      const { x, y, z } = state.ball.position
      // Continue clipping the full footprint after the centre crosses the line.
      // Fade the floor receiver in independently as the table stops occluding it.
      const gap = Math.max(0, y - TABLE.ballRadius - TABLE.height)
      const baseRadius = TABLE.ballRadius * 1.45
      const radius = baseRadius + gap * spreadX
      const above = MathUtils.smoothstep(y, TABLE.height, TABLE.height + TABLE.ballRadius)
      // Project the lower tangent of the ball so the footprint meets the
      // bounce point exactly at zero clearance. At greater heights the two
      // banks combine into a power-weighted centre. A mapped key already
      // contributes to this shift and only needs the remaining fill.
      const rise = Math.min(gap, 1.5)
      const scale = rise / (height - TABLE.height - rise)
      const sourceX = railX * (2 * material.uniforms.keyShare.value - 1)
      const tx = x + (x - sourceX) * scale
      const tz = z + z * scale
      const along = baseRadius + gap * spreadZ
      quad(0, tx, tz, radius, along, above * strength(gap), true)
      // Blend through the edge in projected space. Corners can reveal a
      // floor patch on both axes and the long axis clears the deck later.
      const overlapX = 1 - MathUtils.smoothstep(Math.abs(tx) - TABLE.width / 2, -radius, radius)
      const overlapZ = 1 - MathUtils.smoothstep(Math.abs(tz) - TABLE.length / 2, -along, along)
      const exposed = 1 - above * overlapX * overlapZ
      const floorGap = Math.max(0, y - TABLE.ballRadius)
      const floorRise = Math.min(floorGap, 1.5 + TABLE.height)
      const floorScale = floorRise / (height - floorRise)
      quad(16, x + (x - sourceX) * floorScale, z + z * floorScale,
        baseRadius + floorGap * spreadX, baseRadius + floorGap * spreadZ, exposed * strength(floorGap))
      // Body-scale ambient occlusion is independent of individual foot poses.
      for (let i = 0; i < 2; i++) {
        const root = state.players[i].position
        quad(4 + i * 4, root.x, root.z, 0.63, 0.34, 0.24 * Math.exp(-6 * Math.max(0, root.y)))
      }
      upload(positions)
      upload(profile)
      shadows.visible = true
    },
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
