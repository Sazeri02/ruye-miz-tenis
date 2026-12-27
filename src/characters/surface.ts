import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  MathUtils,
  MeshStandardMaterial,
  Skeleton,
  SkinnedMesh,
  Uint16BufferAttribute,
  Vector3,
} from 'three'
import { hairTangents } from '../materials/groom'
import type { SkinJoint as Joint } from './rig'

export type Point = [number, number, number]
export type Pigment = number | Color
export type Weight =
  | Joint
  | [Joint, Joint, number]
  | [Joint, Joint, number, Joint, number]
// Optional normal transfer for overlapping skin patches. The three
// indices refer to an existing triangle on this same surface.
export interface NormalBlend {
  triangle: [number, number, number]
  weights: Point
  strength: number
}
type DirectionNormalBlend = { direction: Vector3; weight: number }
type Sample = (u: number, v: number) => [Point, Weight, Pigment, (NormalBlend | DirectionNormalBlend)?]
type Sector = 'scalp' | [centre: number, width: number]
// Ring centre y, x and z radii, x and z offsets. Stack bottom to top.
export type Ring = [number, number, number, number?, number?]
export const mix = (
  from: Joint,
  to: Joint,
  value: number,
  lo: number,
  hi: number,
): Weight => [from, to, MathUtils.smoothstep(value, lo, hi)]

/** One indexed surface and one draw per physical material, including trims.
 * Weld each longitudinal seam so normals interpolate across it. */
export class Surface {
  private coordinates: number[] = []
  private seams: number[] = []
  private blends: Array<DirectionNormalBlend & { index: number }> = []
  private positions: number[] = []
  private colors: number[] = []
  private joints: number[] = []
  private weights: number[] = []
  private indices: number[] = []
  private boneIndices: Map<string, number>
  private color = new Color()
  private flow: Array<{
    ids: Uint32Array
    stride: number
    sector?: Sector
  }> = []
  private normalBlends: [number, NormalBlend][] = []

  constructor(
    private skeleton: Skeleton,
    readonly detail: number,
    private unwrap = false,
  ) {
    this.boneIndices = new Map(skeleton.bones.map((b, i) => [b.name, i]))
  }

  /** Join closed rings of differing densities. Both share a phase and winding. */
  stitch(lower: Uint32Array, upper: Uint32Array) {
    const n = lower.length,
      m = upper.length
    let i = 0,
      j = 0
    while (i < n || j < m) {
      const a = lower[i % n],
        b = upper[j % m]
      // Match angular midpoints to avoid long diagonals across the nape.
      if ((2 * i + 1) * m <= (2 * j + 1) * n)
        this.indices.push(a, lower[++i % n], b)
      else this.indices.push(a, upper[++j % m], b)
    }
  }

  grid(around: number, rows: number, sample: Sample, loop = true) {
    const offset = this.positions.length / 3
    const split = loop && this.unwrap
    const stride = loop && !split ? around : around + 1
    const map = new Uint32Array((rows + 1) * stride)
    const same = (point: Point, id: number) => {
      const k = id * 3
      return (
        Math.abs(point[0] - this.positions[k]) < 1e-9 &&
        Math.abs(point[1] - this.positions[k + 1]) < 1e-9 &&
        Math.abs(point[2] - this.positions[k + 2]) < 1e-9
      )
    }
    for (let i = 0; i <= rows; i++)
      for (let j = 0; j < stride; j++) {
        const [point, weight, tint, blend] = sample(
          split && j === around ? 0 : j / around,
          i / rows,
        )
        // Ellipsoid poles and lip corners collapse to one point. Share
        // that vertex across adjacent cells, retaining explicit textile UVs.
        const key = i * stride + j
        if (!this.unwrap) {
          if (j > 0 && same(point, map[key - 1])) {
            map[key] = map[key - 1]
            continue
          }
          if (i > 0 && same(point, map[key - stride])) {
            map[key] = map[key - stride]
            continue
          }
        }
        map[key] = this.positions.length / 3
        if (blend && 'triangle' in blend) this.normalBlends.push([map[key], blend])
        if (this.unwrap) {
          this.coordinates.push(j / around, i / rows)
          if (split && j === 0)
            this.seams.push(offset + i * stride, offset + i * stride + around)
        }
        if (blend && 'direction' in blend) this.blends.push({ index: map[key], ...blend })
        this.positions.push(...point)
        const c = this.color.set(tint)
        this.colors.push(c.r, c.g, c.b)
        const [a, b, t, cJoint, third = 0] =
          typeof weight === 'string' ? ([weight, weight, 0] as const) : weight
        this.joints.push(
          this.boneIndices.get(a)!,
          this.boneIndices.get(b)!,
          cJoint ? this.boneIndices.get(cJoint)! : 0,
          0,
        )
        this.weights.push(1 - t - third, t, third, 0)
      }
    for (let i = 0; i < rows; i++)
      for (let j = 0; j < around; j++) {
        const p = i * stride + j,
          q = i * stride + ((j + 1) % stride)
        const a = map[p],
          b = map[q],
          c = map[p + stride],
          d = map[q + stride]
        if (a !== b && a !== c && b !== c) this.indices.push(a, b, c)
        if (b !== d && b !== c && d !== c) this.indices.push(b, d, c)
      }
    return { ids: map, stride }
  }

  /** A closed scalp or an overlying lock with centre and width in radians. */
  lock(columns: number, rows: number, sample: Sample, sector?: Sector) {
    this.flow.push({
      ...this.grid(columns, rows, sample, sector === 'scalp'),
      sector,
    })
  }

  /** Project strand derivatives into the local tangent plane. Retain
   * the library's stable frame for the scalp and any degenerate tangent. */
  comb(geometry: BufferGeometry) {
    const tangents = hairTangents(geometry)
    const { position, normal } = geometry.attributes
    const n = new Vector3(),
      p = new Vector3(),
      t = new Vector3()
    const guide = new Float32BufferAttribute(2 * position.count, 2)
    for (const { ids, stride, sector } of this.flow) {
      for (let k = 0; k < ids.length; k++) {
        const i = ids[k]
        // Carry the strand's root angle along the whole curve. Interpolate
        // on the unit circle across the welded seam, fading out at the pole.
        const column = k % stride
        const first = k - column
        const tip = ids[first] === ids[first + stride - 1]
        // The apex retains the library fallback. At a welded lock tip
        // only its centre column supplies a tangent.
        if (tip && (sector === 'scalp' || column !== Math.floor(stride / 2)))
          continue
        if (!tip && sector) {
          const angle =
            sector === 'scalp'
              ? (2 * Math.PI * column) / stride
              : sector[0] + sector[1] * (column / (stride - 1) - 0.5)
          guide.setXY(i, Math.sin(angle), Math.cos(angle))
        }
        const before = ids[k - stride] ?? i,
          after = ids[k + stride] ?? i
        n.fromBufferAttribute(normal, i).normalize()
        t.fromBufferAttribute(position, after).sub(
          p.fromBufferAttribute(position, before),
        )
        t.addScaledVector(n, -t.dot(n))
        if (t.lengthSq() < 1e-14) continue
        t.normalize()
        tangents.setXYZ(i, t.x, t.y, t.z)
      }
    }
    geometry.setAttribute('tangent', tangents)
    geometry.setAttribute('hairGuide', guide)
  }

  /** Close a planar ring. Use a distinct centre UV in each wedge to
   * avoid a triangle spanning the entire knit or a zero-area fan. */
  closeTop(around = this.detail) {
    const first = this.positions.length / 3 - around - Number(this.unwrap)
    if (!this.unwrap) {
      for (let i = 1; i < around - 1; i++)
        this.indices.push(first, first + i, first + i + 1)
      return
    }
    const center = new Vector3(),
      temp = new Vector3()
    for (let i = 0; i < around; i++)
      center.add(temp.fromArray(this.positions, 3 * (first + i)))
    center.divideScalar(around)
    for (let i = 0; i < around; i++) {
      const vertex = first + i
      this.indices.push(vertex, vertex + 1, this.positions.length / 3)
      this.positions.push(center.x, center.y, center.z)
      this.coordinates.push((i + 0.5) / around, 1.008)
      this.colors.push(...this.colors.slice(3 * vertex, 3 * vertex + 3))
      this.joints.push(...this.joints.slice(4 * vertex, 4 * vertex + 4))
      this.weights.push(...this.weights.slice(4 * vertex, 4 * vertex + 4))
    }
  }

  loft(
    rings: Ring[],
    weight: Weight | ((y: number, angle: number) => Weight),
    color: Pigment,
    sculpt?: (p: Point, angle: number, row: number) => Pigment | undefined,
    around = this.detail,
  ) {
    this.grid(around, rings.length - 1, (u, v) => {
      const row = Math.round(v * (rings.length - 1))
      const [y, width, depth, x = 0, z = 0] = rings[row]!
      const a = u * Math.PI * 2
      const p: Point = [x + Math.sin(a) * width, y, z + Math.cos(a) * depth]
      const paint = sculpt?.(p, a, row) ?? color
      return [p, typeof weight === 'function' ? weight(y, a) : weight, paint]
    })
  }

  oval(
    [x, y, z]: Point,
    [w, h, d]: Point,
    bone: Weight,
    tint: Pigment,
    around = this.detail / 2,
  ) {
    this.grid(around, Math.max(5, Math.ceil(around * 0.65)), (u, v) => {
      const a = u * Math.PI * 2,
        b = (v - 0.5) * Math.PI,
        r = Math.cos(b)
      return [
        [x + w * Math.sin(a) * r, y + h * Math.sin(b), z + d * Math.cos(a) * r],
        bone,
        tint,
      ]
    })
  }

  /** Variable-radius sweep. Transport a tangent frame along the curve. */
  cord(
    path: Point[],
    radii: number[],
    bone: Weight | ((ring: number) => Weight),
    tint: Pigment,
    n = 6,
  ) {
    const points = path.map((p) => new Vector3(...p))
    let axis = new Vector3(0, 0, 1)
    const frames = points.map((_, i) => {
      const t = points[Math.min(i + 1, points.length - 1)]!.clone()
        .sub(points[Math.max(0, i - 1)]!)
        .normalize()
      if (Math.abs(t.dot(axis)) > 0.995) axis = new Vector3(1, 0, 0)
      const x = new Vector3().crossVectors(t, axis).normalize()
      axis = new Vector3().crossVectors(x, t)
      return { x, z: axis }
    })
    return this.sweep(n, points, (u, v) => {
      const i = Math.round(v * (points.length - 1)),
        { x, z } = frames[i]!
      const a = 2 * Math.PI * u,
        r = radii[i]!
      return [
        points[i]!.clone()
          .addScaledVector(x, r * Math.sin(a))
          .addScaledVector(z, r * Math.cos(a))
          .toArray() as Point,
        typeof bone === 'function' ? bone(i) : bone,
        tint,
      ]
    })
  }

  /** Closed cross sections with an explicit centre line for surface details. */
  sweep(n: number, points: Vector3[], sample: Sample) {
    const { ids, stride } = this.grid(n, points.length - 1, sample)
    // Sample the actual swept triangles for small surface details such as
    // nails. Follow the diagonal used by grid, including its welded seam.
    return (row: number, turn: number, offset: number): Point => {
      const around = MathUtils.euclideanModulo(turn * n, n)
      const i = Math.floor(row),
        j = Math.floor(around)
      const u = around - j,
        v = row - i
      const sample = (r: number, c: number) =>
        new Vector3().fromArray(this.positions, 3 * ids[r * stride + (c % n)])
      const p = sample(i, j + 1)
        .multiplyScalar(u)
        .addScaledVector(sample(i + 1, j), v)
      if (u + v <= 1) p.addScaledVector(sample(i, j), 1 - u - v)
      else
        p.copy(sample(i, j + 1))
          .multiplyScalar(1 - v)
          .addScaledVector(sample(i + 1, j), 1 - u)
          .addScaledVector(sample(i + 1, j + 1), u + v - 1)
      const center = points[i].clone().lerp(points[i + 1], v)
      const radial = p.clone().sub(center).normalize()
      return p.addScaledVector(radial, offset).toArray()
    }
  }

  geometry() {
    const g = new BufferGeometry()
    g.setIndex(this.indices)
    g.setAttribute('position', new Float32BufferAttribute(this.positions, 3))
    g.setAttribute('color', new Float32BufferAttribute(this.colors, 3))
    g.setAttribute('skinIndex', new Uint16BufferAttribute(this.joints, 4))
    g.setAttribute('skinWeight', new Float32BufferAttribute(this.weights, 4))
    g.computeVertexNormals()
    // Resolve after stitching but before skinning. Blending in bind space
    // preserves the roll of the moving lids without work on each frame.
    if (this.normalBlends.length) {
      const normals = g.attributes.normal
      const base = new Vector3(),
        n = new Vector3()
      for (const [id, { triangle, weights, strength }] of this.normalBlends) {
        base.set(0, 0, 0)
        for (let i = 0; i < 3; i++)
          base.addScaledVector(
            n.fromBufferAttribute(normals, triangle[i]),
            weights[i],
          )
        n.fromBufferAttribute(normals, id)
          .lerp(base.normalize(), strength)
          .normalize()
        normals.setXYZ(id, n.x, n.y, n.z)
      }
    }
    // Blend normals where adjacent volumes share a skin surface. Retain
    // their individual topology, skin weights and silhouette.
    if (this.blends.length) {
      const normal = g.attributes.normal
      const n = new Vector3()
      for (const { index, direction, weight } of this.blends) {
        n.fromBufferAttribute(normal, index).lerp(direction, weight).normalize()
        normal.setXYZ(index, n.x, n.y, n.z)
      }
    }
    if (this.unwrap) {
      g.setAttribute('uv', new Float32BufferAttribute(this.coordinates, 2))
      // Independent UVs on both sides of the seam require matching normals.
      const n = g.attributes.normal,
        a = new Vector3(),
        b = new Vector3()
      for (let i = 0; i < this.seams.length; i += 2) {
        const l = this.seams[i],
          r = this.seams[i + 1]
        a.fromBufferAttribute(n, l).add(b.fromBufferAttribute(n, r)).normalize()
        n.setXYZ(l, a.x, a.y, a.z)
        n.setXYZ(r, a.x, a.y, a.z)
      }
    }
    return g
  }

  finish(name: string, roughness: number, finish?: MeshStandardMaterial) {
    const g = this.geometry()
    const m =
      finish ?? new MeshStandardMaterial({ vertexColors: true, roughness })
    m.name = name
    const mesh = new SkinnedMesh(g, m)
    mesh.name = name
    mesh.castShadow = mesh.receiveShadow = true
    mesh.bind(this.skeleton)
    // Avoid culling against a stale bind-pose AABB during lunges.
    mesh.frustumCulled = false
    return mesh
  }
}
