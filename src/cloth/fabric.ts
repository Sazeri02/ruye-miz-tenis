import { BufferAttribute, BufferGeometry, SkinnedMesh, Vector3, type Mesh } from 'three'

import { fitLimbs, type SectionCache } from './thigh'
import { trimConstraint } from './trim'
import { fitHem } from './waist'
import { sleeves } from './sleeve'
import type { LimbLoads } from './motion'
import { projectionData } from './projection'
import { posedNormals } from './posed'

export type Garment = 'jersey' | 'sleeve' | 'shorts'

/** Dimensions in metres. Tunings assume the model already represents gravity at rest. */
const fabrics = {
  jersey: { clearance: 0.006, travel: 0.033, crease: 0.0065, stiffness: 540, damping: 16 },
  shorts: { clearance: 0.004, travel: 0.022, crease: 0.0034, stiffness: 820, damping: 22 },
  sleeve: { clearance: 0.003, travel: 0.015, crease: 0.0027, stiffness: 1120, damping: 27 },
}

export const STEP = 1 / 120

/** One particle for coincident vertices, including UV splits and unindexed triangles. */
function topology(geometry: BufferGeometry, scale: Vector3) {
  const map = new Map<number, number>()
  const source = geometry.getAttribute('position')
  const particle = new Uint32Array(source.count)
  const coords: number[] = []
  const next = new Int32Array(source.count)
  const p = new Vector3()
  for (let i = 0; i < source.count; i++) {
    p.fromBufferAttribute(source, i).multiply(scale)
    // Select a bucket without allocating an array and string per
    // vertex. Verify all three quantized coordinates before welding.
    const x = Math.round(p.x*1e6), y = Math.round(p.y*1e6), z = Math.round(p.z*1e6)
    const key = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)
    const head = map.get(key) ?? -1
    let index = head
    while (index >= 0) {
      const j = 3*index
      if (Math.round(coords[j]*1e6) === x && Math.round(coords[j+1]*1e6) === y &&
          Math.round(coords[j+2]*1e6) === z) break
      index = next[index]
    }
    if (index < 0) {
      index = coords.length/3
      next[index] = head
      map.set(key, index)
      coords.push(p.x, p.y, p.z)
    }
    particle[i] = index
  }
  const triangles = geometry.index
    ? Uint32Array.from(geometry.index.array, i => particle[i])
    : particle
  const graph = new BufferGeometry()
  const rest = Float32Array.from(coords)
  graph.setAttribute('position', new BufferAttribute(rest, 3))
  graph.setIndex(new BufferAttribute(triangles, 1))
  graph.computeVertexNormals()
  const normals = graph.getAttribute('normal').array as Float32Array
  // The sign of the first triangle offset marks boundary (+) or
  // interior (−). Allocate one exact-sized spring buffer after counting.
  const seen = new Map<number, number>()
  for (let i = 0; i < triangles.length; i++) {
    const a = triangles[i], b = triangles[i % 3 === 2 ? i - 2 : i + 1]
    if (a === b) continue
    const id = Math.min(a,b) * particle.length + Math.max(a,b)
    const first = seen.get(id)
    seen.set(id, first === undefined ? i+1 : -Math.abs(first))
  }
  const edges = new Float32Array(seen.size * 5)
  const boundary = new Uint8Array(rest.length / 3)
  let cursor = 0
  for (const offset of seen.values()) {
    const i = Math.abs(offset)-1
    const a = triangles[i], b = triangles[i % 3 === 2 ? i - 2 : i + 1]
    edges[cursor] = 3*a
    edges[cursor+1] = 3*b
    if (offset > 0) boundary[a] = boundary[b] = 1
    cursor += 5
  }
  return { rest, normals, particle, graph, boundary, edges }
}

const smooth = (v: number) => {
  const t = Math.max(0, Math.min(v, 1))
  return t * t * (3 - 2 * t)
}

/**
 * Damped Verlet motion on the rendered triangle network. A signed-distance
 * limit along each fit normal approximates the body under the sewn garment.
 */
export function createFabric(geometry: BufferGeometry, kind: Garment, scale: Vector3, inner?: BufferGeometry, wearer?: Mesh, cache?: SectionCache) {
  const { rest, normals, particle, graph, boundary, edges } = topology(geometry, scale)
  const spec = fabrics[kind]
  const count = rest.length / 3
  // Trim can be much thinner than a yarn-scale fold. In particular, two
  // sides of a turned cuff can have almost opposite normals. Taper the
  // authored relief by the shortest adjacent rest edge before fitting.
  const relief = new Float32Array(count).fill(1)
  // Reuse the original edge lengths when grouping the turned trim.
  // These differ from constraint rest lengths, which include relief.
  const cut = new Float64Array(edges.length / 5)
  const rim = kind !== 'shorts' && wearer instanceof SkinnedMesh ? new Float32Array(count) : undefined
  for (let e = 0; e < edges.length; e += 5) {
    const a = edges[e], b = edges[e+1]
    const length = Math.hypot(rest[a]-rest[b], rest[a+1]-rest[b+1], rest[a+2]-rest[b+2])
    cut[e/5] = length
    if (rim && boundary[a/3] && boundary[b/3]) {
      rim[a/3] = Math.max(rim[a/3], length)
      rim[b/3] = Math.max(rim[b/3], length)
    }
    const detail = smooth((length - 0.004) / 0.009)
    relief[a/3] = Math.min(relief[a/3], detail)
    relief[b/3] = Math.min(relief[b/3], detail)
  }
  // The leg panel is supported by the pelvis through a short blend
  // region. Skinning already compresses this panel in a deep stance.
  // Use the hip weight to taper both sculpted relief and extra motion.
  const support = new Float32Array(count).fill(1)
  const sleeve = kind !== 'shorts' ? sleeves(wearer, particle, rest) : undefined
  let panel = sleeve?.panel
  if (kind === 'shorts' && wearer instanceof SkinnedMesh) {
    const bones = wearer.skeleton.bones
    const hip = bones.findIndex(b => b.name === 'hips')
    const left = bones.findIndex(b => b.name === 'leftUpperLeg')
    const right = bones.findIndex(b => b.name === 'rightUpperLeg')
    panel = new Int8Array(count)
    const { skinIndex, skinWeight } = geometry.attributes
    let hasLegPanel = false
    for (let v = 0; v < particle.length; v++) {
      const j = particle[v]
      let w = 0
      for (let c = 0; c < 4; c++) {
        const id = skinIndex.getComponent(v,c)
        const influence = skinWeight.getComponent(v,c)
        if (id === hip) w += influence
        if (influence > 0.5 && (id === left || id === right)) panel[j] = id === left ? 1 : -1
      }
      if (w < 0.1) hasLegPanel = true
      support[j] = Math.min(support[j], 1 - smooth(w / 0.55))
    }
    // Rigidly parented shorts still need a free lower edge.
    if (!hasLegPanel) support.fill(1)
  }
  const weight = new Float32Array(count)
  const crease = new Float32Array(count)
  const shear = new Float32Array(count)
  // Sleeves and shorts use a signed response on one cut. The jersey
  // torso tightens on a different diagonal when the player turns back.
  const reverseShear = kind === 'jersey' ? new Float32Array(count) : shear
  const contour = rest.slice()
  const fit = rest.slice()
  const x = rest.slice()
  const previous = rest.slice()
  graph.computeBoundingBox()
  const box = graph.boundingBox!
  const center = box.getCenter(new Vector3())
  const height = Math.max(1e-5, box.max.y - box.min.y)
  for (let j = 0; j < count; j++) {
    const i = 3*j
    const t = (box.max.y - rest[i+1]) / height
    const theta = Math.atan2((rest[i+2] - center.z) / (box.max.z - center.z || 1),
      (rest[i] - center.x) / (box.max.x - center.x || 1))
    weight[j] = support[j] * smooth((t - 0.16) / 0.74)
    // Curved pulling lines from the underarm, interrupted by areas of flat
    // cloth. Narrow ridges taper more quickly than the valleys beside them.
    const side = Math.cos(theta)
    const phase = 6.8*t + 2.4*side + 0.6*Math.sin(3*theta)
    const bias = Math.sin(8*theta + phase) * (0.55 + 0.45*Math.cos(3*theta + 5*t))
    const gather = Math.sin(29*t + 4.5*side + 1.7*Math.sin(2*theta + t))
    const ridge = gather * (0.73 + 0.27*gather)
    const waist = Math.exp(-((t-0.79)**2)/0.027)
    const underarm = Math.exp(-((t-0.34)**2)/0.02) * side*side
    if (sleeve?.panel[j]) {
      const u = sleeve.lengthwise(j)
      const free = smooth((sleeve.influence[j]-0.65) / 0.25)
      const taper = relief[j] * free * smooth((u-0.18)*5) * smooth((0.9-u)*5)
      const oblique = Math.sin(15*u + 2.7*normals[i+2] + 1.6*normals[i]*sleeve.panel[j])
      crease[j] = taper * 0.003 * (0.5 + 0.5*oblique)**2
      // Opposed diagonal yarns trade tension as the arm rolls. Use
      // the local sleeve normal for phase so seams remain continuous.
      const phi = Math.atan2(normals[i+2], normals[i])
      const winding = 12*u + 0.8*Math.sin(2*phi)
      shear[j] = taper * 0.0026 * (Math.sin(winding+3*phi) - Math.sin(winding-3*phi))
      reverseShear[j] = shear[j]
    } else if (kind === 'shorts' && panel?.[j]) {
      // A front crease climbs from the outer thigh towards the crotch.
      // Mirror the cut across the legs, fading before the sewn hem and
      // where the pelvis already compresses the top through skinning.
      const taper = support[j] * relief[j] * smooth((0.92-t)*10)
      const outward = normals[i]*panel[j]
      const line = 15*(t-0.69) - 2.8*outward + 0.6*(1-normals[i+2])
      crease[j] = taper * 0.0045 * (0.5 + 0.5*Math.cos(line))**2
      shear[j] = taper * 0.002 * Math.sin(line)*normals[i]
    } else if (kind === 'jersey' && t > 0.35 && t < 0.92) {
      const taper = relief[j] * smooth((t-0.35)*6) * smooth((0.92-t)*9)
      // The torso pulls along one bias at a time. Two opposite windings
      // around the entire body keep the slope continuous across the flanks.
      const phi = Math.PI/2 - theta
      const diagonal = 3*phi + 0.7*Math.sin(2*phi - 3*t)
      const line = 18*t + 0.7*Math.sin(3*phi + t)
      const left = Math.sin(line+diagonal), right = Math.sin(line-diagonal)
      const slack = taper * 0.009 * (0.8 + 0.2*Math.cos(2*phi + 5*t))
      shear[j] = slack * left * (0.75 + 0.25*left)
      reverseShear[j] = -slack * right * (0.75 + 0.25*right)
      crease[j] = taper * 0.007 * (0.5 + 0.5*Math.sin(16*t + 6*side + 1.1*Math.sin(theta*2)))
    }
    const offset = spec.crease * support[j] * relief[j] * smooth((t-0.08)*4) *
      (0.67*bias + (waist + underarm)*ridge + 0.21*Math.sin(13*theta - 4*t))
    for (let a = i; a < i+3; a++) fit[a] = rest[a] + offset * normals[a]
  }
  const clearance = new Float32Array(count).fill(spec.clearance)
  if (wearer) fitLimbs(wearer, kind !== 'shorts', scale, particle, fit, normals, clearance, cache, rim)
  if (inner) fitHem(inner, scale, fit, normals, clearance)
  // Preserve the tailored rest lengths, including sculpted folds.
  for (let e = 0; e < edges.length; e += 5) {
    const a = edges[e], b = edges[e+1]
    const wa = weight[a/3], wb = weight[b/3]
    const gain = 0.78 / (wa + wb || 1)
    edges[e+3] = wa * gain
    edges[e+4] = wb * gain
    edges[e+2] = Math.hypot(fit[a] - fit[b], fit[a+1] - fit[b+1], fit[a+2] - fit[b+2])
  }
  const constrainTrim = trimConstraint(cut, edges, boundary, fit, normals, clearance, weight, spec.travel)
  const { endpoints, properties } = projectionData(edges, rest.length)
  const triangles = graph.index!.array
  const correct = posedNormals(wearer, geometry, count, triangles, particle, scale)
  const n = new Float32Array(x.length)
  const rendered = geometry.getAttribute('position')
  if (!geometry.getAttribute('normal')) geometry.computeVertexNormals()
  const shading = geometry.getAttribute('normal')
  let visible = x
  function publish(bend?: Vector3, limbs?: LimbLoads) {
    let surface = x
    const movingLimb = limbs && (limbs.left.lengthSq() > 1e-8 || limbs.right.lengthSq() > 1e-8)
    if (bend && (bend.lengthSq() > 1e-8 || movingLimb)) {
      // Transfer pinned rows, piping and other inactive regions in bulk.
      contour.set(x)
      surface = contour
      for (let j = 0; j < count; j++) {
        if (!crease[j] && !shear[j] && !reverseShear[j]) continue
        const i = j*3
        const nx = normals[i], ny = normals[i+1], nz = normals[i+2]
        const dx = x[i]-fit[i], dy = x[i+1]-fit[i+1], dz = x[i+2]-fit[i+2]
        const radial = dx*nx + dy*ny + dz*nz
        const side = panel?.[j]
        const load = side && limbs ? (side > 0 ? limbs.left : limbs.right) : bend
        const compression = Math.max(0, nx*load.x + nz*load.z)
        const fold = 2*compression*crease[j] + load.y*(load.y < 0 ? reverseShear[j] : shear[j])
        const maxNormal = Math.sqrt(Math.max(0,
          spec.travel**2 - (dx*dx + dy*dy + dz*dz) + radial*radial))
        const depth = Math.max(-clearance[j]-radial, -maxNormal-radial,
          Math.min(fold, maxNormal-radial))
        surface[i] = x[i] + nx*depth
        surface[i+1] = x[i+1] + ny*depth
        surface[i+2] = x[i+2] + nz*depth
      }
    }
    // Accumulate area-weighted face normals directly on the welded graph,
    // before copying to UV splits. All temporary buffers are reused.
    n.fill(0)
    for (let t = 0; t < triangles.length; t += 3) {
      const a = 3*triangles[t], b = 3*triangles[t+1], c = 3*triangles[t+2]
      const ux = surface[b]-surface[a], uy = surface[b+1]-surface[a+1], uz = surface[b+2]-surface[a+2]
      const vx = surface[c]-surface[a], vy = surface[c+1]-surface[a+1], vz = surface[c+2]-surface[a+2]
      const ax = uy*vz - uz*vy, ay = uz*vx - ux*vz, az = ux*vy - uy*vx
      n[a] += ax
      n[a+1] += ay
      n[a+2] += az
      n[b] += ax
      n[b+1] += ay
      n[b+2] += az
      n[c] += ax
      n[c+1] += ay
      n[c+2] += az
    }
    visible = surface
    shade(true)
  }
  function shade(writePositions = false) {
    if (!writePositions && !correct) return
    correct?.(visible,n)
    for (let v = 0; v < particle.length; v++) {
      const j = particle[v]
      const i = j*3
      if (writePositions) rendered.setXYZ(v, visible[i] / scale.x, visible[i+1] / scale.y, visible[i+2] / scale.z)
      // Three's normal matrix removes non-uniform object scale at draw time.
      const nx = n[i]*scale.x, ny = n[i+1]*scale.y, nz = n[i+2]*scale.z
      const inv = 1 / (Math.sqrt(nx*nx + ny*ny + nz*nz) || 1)
      shading.setXYZ(v, nx*inv, ny*inv, nz*inv)
    }
    if (writePositions) rendered.needsUpdate = true
    shading.needsUpdate = true
  }
  let previousStep = STEP
  function reset(bend?: Vector3, limbs?: LimbLoads) {
    previousStep = STEP
    previous.set(fit)
    x.set(fit)
    publish(bend, limbs)
  }
  reset()

  function step(accelerations: Float32Array, passes: number, dt: number) {
    // Verlet stores displacement. Convert it back to speed across LOD changes.
    const decay = Math.exp(-spec.damping * dt) * dt / previousStep
    // Suppress small rebounds as the fabric settles against its backing.
    // Fade this extra drag to zero beyond twice the fit clearance so the
    // free panel keeps its momentum through a hard plant.
    const drag = 1 - Math.exp(-16*dt)
    const settleRadius2 = (2*spec.clearance)**2
    previousStep = dt
    const maxDrift = 0.78 * dt
    for (let j = 0; j < count; j++) {
      const i = j*3
      const w = weight[j]
      if (w === 0) continue
      const excursion2 = (fit[i]-x[i])**2 + (fit[i+1]-x[i+1])**2 + (fit[i+2]-x[i+2])**2
      const retention = decay * (1 - drag*Math.max(0, 1-excursion2/settleRadius2))
      // Limit the pulse as one vector. Per-axis clipping would steer the
      // hem toward a diagonal and admit a larger kick on a mixed-axis cut.
      const magnitude2 = accelerations[i]**2 + accelerations[i+1]**2 + accelerations[i+2]**2
      const gain = magnitude2 > 48**2 ? w * 48 / Math.sqrt(magnitude2) : w
      for (let a = 0; a < 3; a++) {
        const k = i + a
        const current = x[k]
        const force = spec.stiffness * (fit[k] - current) - gain * accelerations[k]
        x[k] = current + (current - previous[k]) * retention + dt * dt * force
        previous[k] = current
      }
    }
    for (let pass = 0; pass < passes; pass++) {
      for (let e = 0, k = 0; e < endpoints.length; e += 2, k += 3) {
        const a = endpoints[e], b = endpoints[e+1]
        const wa = properties[k+1], wb = properties[k+2]
        const dx = x[b] - x[a], dy = x[b+1] - x[a+1], dz = x[b+2] - x[a+2]
        const length = Math.sqrt(dx*dx + dy*dy + dz*dz)
        if (length < 1e-8) continue
        const strain = 1 - properties[k] / length
        x[a] = x[a] + dx*wa*strain
        x[a+1] = x[a+1] + dy*wa*strain
        x[a+2] = x[a+2] + dz*wa*strain
        x[b] = x[b] - dx*wb*strain
        x[b+1] = x[b+1] - dy*wb*strain
        x[b+2] = x[b+2] - dz*wb*strain
      }
      for (let j = 0; j < count; j++) {
        const i = j*3
        if (weight[j] === 0) continue
        const dx = x[i] - fit[i], dy = x[i+1] - fit[i+1], dz = x[i+2] - fit[i+2]
        const travel = spec.travel * weight[j]
        const length = Math.sqrt(dx*dx + dy*dy + dz*dz)
        // Straighten the yarn gradually as slack runs out. A rational tail
        // joins the free range with unit slope, approaching but never crossing
        // the safety tether even after a sharp change of direction.
        const slack = travel * 0.72
        const extra = length - slack
        const limit = extra > 0
          ? (slack + extra * (travel - slack) / (travel - slack + extra)) / length
          : 1
        const nx = normals[i], ny = normals[i+1], nz = normals[i+2]
        const signed = (dx*nx + dy*ny + dz*nz) * limit
        const push = Math.max(0, -clearance[j] - signed)
        x[i] = fit[i] + dx*limit + nx*push
        x[i+1] = fit[i+1] + dy*limit + ny*push
        x[i+2] = fit[i+2] + dz*limit + nz*push
        if (pass + 1 === passes) {
          // Limit relative sliding after abrupt pose changes. This segment
          // stays in the convex intersection of tether and contact limits.
          const sx = x[i]-previous[i], sy = x[i+1]-previous[i+1], sz = x[i+2]-previous[i+2]
          const drift2 = sx*sx + sy*sy + sz*sz
          if (drift2 > maxDrift*maxDrift) {
            const factor = maxDrift / Math.sqrt(drift2)
            x[i] = previous[i] + sx*factor
            x[i+1] = previous[i+1] + sy*factor
            x[i+2] = previous[i+2] + sz*factor
          }
        }
      }
    }
    constrainTrim(x)
  }
  return { step, publish, shade, reset, count, rest, particle, weight, dispose: () => graph.dispose(), travel: spec.travel }
}
