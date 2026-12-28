import {
  Box3,
  type Camera,
  type Vector3,
  type Sphere,
  DynamicDrawUsage,
  Frustum,
  InstancedBufferAttribute,
  type Group,
  InstancedMesh,
  LOD,
  Matrix4,
} from 'three'

// Pose writers register the instances they can move before the first
// render. Static chairs, clothes, structures and inactive arms need only
// the margin for float32 matrix precision.
const motion = new WeakMap<InstancedMesh, Float32Array>()
export function allowMotion(mesh: InstancedMesh, index: number, clearance = 0.24) {
  let margins = motion.get(mesh)
  if (!margins) {
    margins = new Float32Array(mesh.count)
    motion.set(mesh, margins)
  }
  margins[index] = Math.max(margins[index]!, clearance)
}

// The sphere remains rigid under rotation. Only its centre can move
// outside the bind sphere, by at most the chord of the maximum sweep.
// Include the whole arc because a first render can start mid-replay.
export function allowPivot(mesh: InstancedMesh, index: number, pivot: Vector3, arc: number) {
  if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
  const centre = mesh.geometry.boundingSphere!.center.clone()
  const pose = new Matrix4()
  mesh.getMatrixAt(index, pose)
  const distance = centre.applyMatrix4(pose).distanceTo(pivot)
  allowMotion(mesh, index, 0.0001 + 2 * distance * Math.sin(Math.min(Math.PI, arc) * 0.5))
}

// An elongated step or door is much thinner than its longest axis.
// Fit the transformed corners once, before clustering the static banks.
const fitted = new Set([
  'seating-terrace',
  'aisle-guides',
  'section-plates',
  'concourse-doors',
  'glass-block',
])

function bank(source: InstancedMesh) {
  // Animation writes to stable indices in source. Only the visible prefix
  // of the corresponding render buffer is drawn. The two share geometry
  // and material, with no shadow pass for these distant audience meshes.
  const draw = new InstancedMesh(source.geometry, source.material, source.count)
  draw.name = source.name
  draw.receiveShadow = source.receiveShadow
  draw.instanceMatrix.setUsage(DynamicDrawUsage)
  draw.instanceMatrix.onUpload(() => draw.instanceMatrix.clearUpdateRanges())
  draw.instanceColor = new InstancedBufferAttribute(new Float32Array(3 * source.count), 3).setUsage(
    DynamicDrawUsage,
  )
  draw.boundingSphere = source.boundingSphere!.clone()
  const margins = motion.get(source)
  draw.boundingSphere.radius += margins ? Math.max(...margins) : 0.0001
  source.geometry.computeBoundingSphere()
  const box = fitted.has(source.name) ? new Box3() : undefined
  if (box) source.geometry.computeBoundingBox()
  const matrix = new Matrix4()
  const bounds = Array.from({ length: source.count }, (_, i) => {
    source.getMatrixAt(i, matrix)
    const sphere = source.geometry.boundingSphere!.clone()
    if (box) box.copy(source.geometry.boundingBox!).applyMatrix4(matrix).getBoundingSphere(sphere)
    else sphere.applyMatrix4(matrix)
    // Extra clearance for elbow arcs, neck pivots and hair.
    sphere.radius += margins?.[i] || 0.0001
    return sphere
  })
  // Keep dynamic entries contiguous in the opaque render stream. Stable
  // order within each partition preserves spatial locality. Pose writers
  // continue to address the original indices, even on a camera cut.
  const order = new Uint32Array(source.count)
  let n = 0
  for (let i = 0; i < source.count; i++) if (!margins?.[i]) order[n++] = i
  if (margins) for (let i = 0; i < source.count; i++) if (margins[i]) order[n++] = i
  // Neighbours in the generation order usually sit together. A coarse
  // sphere can reject an entire group without changing the draw order.
  const stride = 8
  const clusters: { sphere: Sphere; first: number; end: number }[] = []
  for (let first = 0; first < bounds.length; first += stride) {
    const sphere = bounds[order[first]!]!.clone()
    const end = Math.min(first + stride, bounds.length)
    for (let i = first + 1; i < end; i++) sphere.union(bounds[order[i]!]!)
    clusters.push({ sphere, first, end })
  }
  const indices = new Uint32Array(source.count)
  let version = -1
  function select(frustum: Frustum, moved: boolean) {
    let changed = false
    if (moved) {
      let n = 0
      for (const { sphere, first, end } of clusters) {
        if (!frustum.intersectsSphere(sphere)) continue
        for (let j = first; j < end; j++) {
          const i = order[j]!
          if (frustum.intersectsSphere(bounds[i]!)) {
            if (indices[n] !== i) changed = true
            indices[n++] = i
          }
        }
      }
      changed ||= n !== draw.count || version === -1
      draw.count = n
    }
    if (!changed && version === source.instanceMatrix.version) return
    version = source.instanceMatrix.version
    const dst = draw.instanceMatrix,
      src = source.instanceMatrix
    let first = draw.count,
      last = -1
    for (let i = 0; i < draw.count; i++) {
      const index = indices[i]!
      if (!changed) {
        if (!margins?.[index]) continue
        let k = 0
        while (k < 16 && dst.array[16 * i + k] === src.array[16 * index + k]) k++
        if (k === 16) continue
      }
      first = Math.min(first, i)
      last = i
      dst.copyAt(i, src, index)
      if (changed) draw.instanceColor!.copyAt(i, source.instanceColor!, index)
    }
    if (last < 0) return
    // One interval per batch avoids a bufferSubData call per spectator.
    // A previous draw may have been culled before Three uploaded it.
    let start = 16 * first,
      end = 16 * (last + 1)
    for (const range of dst.updateRanges) {
      start = Math.min(start, range.start)
      end = Math.max(end, range.start + range.count)
    }
    dst.clearUpdateRanges()
    dst.addUpdateRange(start, end - start)
    dst.needsUpdate = true
    if (changed) {
      draw.instanceColor!.clearUpdateRanges()
      draw.instanceColor!.addUpdateRange(0, draw.count * 3)
      draw.instanceColor!.needsUpdate = true
    }
  }
  return { source, draw, select }
}

// These batches span opposite banks or the two ends of the table.
// Each embossed apron badge spans all seven letters in a single mesh.
const distributed = new Set([
  'board-RUYE',
  'board-MIZ',
  'apron-badge',
  'channel-block',
  'diode-block',
  'lacquer-block',
  'vinyl-block',
  'aisle-rails',
  ...fitted,
  'surrounds',
  'board-braces',
  'camera-lenses',
  'folded-towels',
])

// Three invokes LOD.update with the actual camera before projecting children.
// This also handles camera cuts that occur after the studio module's frame hook.
export class ArenaLOD extends LOD {
  private readonly view = new Matrix4()
  private readonly previous = new Matrix4()
  private readonly frustum = new Frustum()
  private readonly banks: ReturnType<typeof bank>[] = []
  private mounted = false
  constructor(group: Group) {
    super()
    this.name = group.name
    this.add(...group.children)
  }
  override update(camera: Camera) {
    if (!this.mounted) {
      for (const child of [...this.children]) {
        if (
          !(child instanceof InstancedMesh) ||
          (child.count < 128 && !distributed.has(child.name)) ||
          child.castShadow ||
          child.name === 'net-threads'
        )
          continue
        const layer = bank(child)
        this.banks.push(layer)
        this.remove(child)
        this.add(layer.draw)
        layer.draw.updateMatrixWorld(true)
      }
    }
    this.view
      .multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
      .multiply(this.matrixWorld)
    const moved = !this.mounted || !this.view.equals(this.previous)
    if (moved) {
      this.previous.copy(this.view)
      this.frustum.setFromProjectionMatrix(this.view, camera.coordinateSystem)
    }
    for (const layer of this.banks) layer.select(this.frustum, moved)
    this.mounted = true
  }
  disposeBuffers() {
    for (const layer of this.banks) layer.source.dispose()
    this.banks.length = 0
  }
}
