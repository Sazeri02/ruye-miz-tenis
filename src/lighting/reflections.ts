import {
  Bone, InstancedMesh, MeshStandardMaterial, ShaderChunk, Vector3,
  type Object3D, type Scene, type Texture,
} from 'three'
import { TABLE } from '../contracts'
import { height, sampleHeight, railX, tilt } from './ceiling'

// The actor roots are siblings of the arena. Avoid a recursive search
// through the whole venue (or allocating a callback) on every draw.
function actor(scene: Scene, name: string) {
  for (const child of scene.children) if (child.name === name) return child
}

// Read the same world transforms as the visible skinned shoes. The rig is
// optional and attaches after lighting. No animation clock or pose history.
function footwear() {
  const heels = Array.from({ length: 4 }, () => new Vector3())
  const spans = heels.map(() => new Vector3())
  const roots: (Object3D | undefined)[] = []
  const shoes: (Object3D | undefined)[] = []
  const feet: (Object3D | undefined)[] = []
  function sample(scene: Scene) {
    for (let side = 0; side < 2; side++) {
      const root = actor(scene, side === 0 ? 'athlete-0' : 'athlete-1')
      if (root !== roots[side]) {
        roots[side] = root
        shoes[side] = root?.getObjectByName('shoes')
        feet[2 * side] = root?.getObjectByName('leftFoot')
        feet[2 * side + 1] = root?.getObjectByName('rightFoot')
      }
      for (let i = side * 2; i < side * 2 + 2; i++) {
        const foot = feet[i]
        if (root?.visible && shoes[side]?.visible && foot instanceof Bone && foot.parent) {
          // Bind sole spans z = [-.065, .181] at y = -.092 m.
          heels[i].set(0, -.041, -.018).applyMatrix4(foot.matrixWorld)
          spans[i].set(0, -.058, .136).applyMatrix4(foot.matrixWorld).sub(heels[i])
        } else {
          heels[i].set(0, -1, 0)
          spans[i].set(0, 0, 0)
        }
      }
    }
  }
  return { heels, spans, sample }
}

// Bounded approximation of the coverage of a small object in the GGX
// lobe. Its apparent area shrinks as the cone footprint grows with range.
const coverage = /* glsl */ `
  float courtCoverage(vec3 offset, vec3 ray, float radius, float alpha) {
    float distanceToObject = dot(offset, ray);
    vec3 miss = offset - distanceToObject * ray;
    float variance = radius * radius + pow2(1.4 * alpha * distanceToObject);
    float weight = pow2(variance / (variance + dot(miss, miss)));
    return smoothstep(0., radius, distanceToObject) * weight * radius * radius / variance;
  }
`

// Integrate visibility of the opaque deck over a soft-edged cone. Project
// both edges independently: once the lobe is wider than the table, the
// peak must drop. Only indirect specular light is affected here.
const floorResponse = /* glsl */ `
    vec2 extent = vec2(${TABLE.width / 2}, ${TABLE.length / 2});
    float distanceUp = ${TABLE.height} / max(0.08, reflectVec.y);
    vec2 centre = origin.xz + distanceUp * reflectVec.xz;
    float spread = 1.8 * alpha * distanceUp;
    vec2 coverage = smoothstep(-spread, spread, centre + extent)
                  - smoothstep(-spread, spread, centre - extent);
    if (courtBlocker) visibility -= 0.90 * coverage.x * coverage.y;
    // Project each heel-to-toe capsule into the plane normal to the
    // reflected ray, then find the closest point on that finite segment.
    for (int i = 0; i < 4; i++) {
      vec3 offset = courtHeels[i] - origin;
      if (courtHeels[i].y < 0.0 || dot(offset, offset) > 0.36) continue;
      vec3 span = courtSpans[i];
      vec3 across = span - dot(span, reflectVec) * reflectVec;
      float t = saturate(-dot(offset, across) / max(dot(across, across), 1.e-6));
      float sole = courtCoverage(offset + t * span, reflectVec, 0.05, alpha);
      localWeight = max(localWeight, sole * (1. - smoothstep(0.16, 0.36, dot(offset, offset))));
    }
`

const tableResponse = /* glsl */ `
    // Fraction of the reflected cone crossing the net below its top
    // and below the 15 mm tape. The 0.88 mm threads at roughly 9 mm
    // pitch cover about 18% of the mesh once overlaps are removed.
    vec2 netY = vec2(${TABLE.netHeight}, ${TABLE.netHeight - 0.015});
    vec2 slope = abs(origin.z) * reflectVec.y / netY + sign(origin.z) * reflectVec.z;
    vec2 crossNet = 1. - smoothstep(-1.8 * alpha, 1.8 * alpha, slope);
    if (courtBlocker) {
      visibility -= .18 * crossNet.y;
      localWeight = crossNet.x - crossNet.y;
    }
    vec3 offset = courtBall - origin;
    if (offset.y > 0.) {
      localWeight = max(localWeight, courtCoverage(offset, reflectVec, ${TABLE.ballRadius}, alpha));
    }
`

// Three has already bent the dominant GGX ray toward the normal. Intersect
// that ray with the diffuser plane and look back from the capture point.
// Multiplying the result by ray.y avoids dividing at grazing incidence.
const ray = 'reflectVec = inverseTransformDirection( reflectVec, viewMatrix );'
const result = 'return envMapColor.rgb * envMapIntensity;'
function projected(floor: boolean) {
  const chunk = ShaderChunk.envmap_physical_pars_fragment
  if (!chunk.includes(ray) || !chunk.includes(result)) return chunk
  const uniforms = floor ? 'uniform vec3 courtHeels[4], courtSpans[4];' : 'uniform vec3 courtBall;'
  return 'uniform bool courtProbe, courtBlocker;\n' + uniforms + coverage + chunk.replace(ray, `
  ${ray}
  float visibility = 1.;
  float localWeight = 0.;
  if (courtProbe && reflectVec.y > 0.0 && dot(normal, viewMatrix[1].xyz) > 0.9) {
    vec3 origin = cameraPosition - vViewPosition * mat3(viewMatrix);
    float alpha = roughness * roughness;
    ${floor ? floorResponse : tableResponse}
    float bankSlope = ${Math.tan(tilt).toFixed(8)};
    float bankSide = origin.x * reflectVec.y + (${height.toFixed(2)} - origin.y) * reflectVec.x < 0. ? -1. : 1.;
    float denominator = reflectVec.y + bankSlope * bankSide * reflectVec.x;
    float numerator = ${height.toFixed(2)} + bankSlope * ${railX} - origin.y - bankSlope * bankSide * origin.x;
    if (denominator > 1.e-5 && numerator > 0.) {
      vec3 hit = reflectVec * numerator + (origin - vec3(0., ${sampleHeight}, 0.)) * denominator;
      reflectVec = normalize(hit);
    }
  }
`).replace(result, `
    // Estimate the return from the off-white upper, tape or ball underside.
    vec3 nearby = ${floor ? 'vec3(.64, .69, .73)' : 'vec3(.64, .68, .71)'};
    return mix(envMapColor.rgb * visibility, nearby, localWeight) * envMapIntensity;
  `)
}

function bind(material: MeshStandardMaterial, floor: boolean,
  blocker: Object3D | undefined, getProbe: () => Texture | null) {
  const compile = material.onBeforeCompile
  const render = material.onBeforeRender
  const key = material.customProgramCacheKey
  const previousKey = key.call(material)
  const local = { value: false }
  const occlusion = { value: false }
  const shoes = floor ? footwear() : undefined
  const ball = new Vector3()
  material.customProgramCacheKey = () => previousKey + (floor ? '/floor-probe-v1' : '/deck-probe-v1')
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer)
    shader.uniforms.courtProbe = local
    shader.uniforms.courtBlocker = occlusion
    if (shoes) {
      shader.uniforms.courtHeels = { value: shoes.heels }
      shader.uniforms.courtSpans = { value: shoes.spans }
    } else shader.uniforms.courtBall = { value: ball }
    shader.fragmentShader = shader.fragmentShader.replace('#include <envmap_physical_pars_fragment>', projected(floor))
  }
  material.onBeforeRender = function (renderer, scene, camera, geometry, object, group) {
    render.call(this, renderer, scene, camera, geometry, object, group)
    local.value = !!scene.environment && scene.environment === getProbe() && !this.envMap
    if (!local.value) return
    occlusion.value = !!blocker?.visible && !!blocker.parent
    if (shoes) shoes.sample(scene)
    else {
      const match = actor(scene, 'Match ball')
      if (match?.visible) ball.setFromMatrixPosition(match.matrixWorld)
      else ball.set(0, -1, 0)
    }
  }
  material.needsUpdate = true
  return () => {
    material.onBeforeCompile = compile
    material.onBeforeRender = render
    material.customProgramCacheKey = key
    material.needsUpdate = true
  }
}

export function courtReflections(scene: Scene, getProbe: () => Texture | null) {
  const arena = scene.getObjectByName('Arena')
  const restore: Array<() => void> = []
  for (const name of ['floor', 'table-fields']) {
    const mesh = arena?.getObjectByName(name)
    if (!(mesh instanceof InstancedMesh) || !(mesh.material instanceof MeshStandardMaterial)) continue
    // Table fields and all five inlays share one paint material.
    const expected = name === 'floor' ? 'arena/sports-floor' : 'arena/inlaid-paint'
    const blocker = arena?.getObjectByName(name === 'floor' ? 'table-fields' : 'net-tape')
    if (mesh.material.name === expected) restore.push(bind(mesh.material, name === 'floor', blocker, getProbe))
  }
  return () => restore.forEach(release => release())
}
