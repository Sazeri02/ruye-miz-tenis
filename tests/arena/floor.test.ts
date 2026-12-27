import {
  DataTexture, InstancedMesh, Matrix4, RepeatWrapping, RGFormat, ShaderLib, Vector3, type WebGLRenderer,
} from 'three'
import { expect, it, vi } from 'vitest'
import { Parts } from '../../src/arena/batches'
import { makeCourt } from '../../src/arena/court'
import { sportsFloor } from '../../src/arena/floor'
import { applyScuffs } from '../../src/arena/floorWear'
import { venueFor } from '../../src/arena/venue'

it('builds four recessed welds in one closed mat with continuous metre-space UVs', () => {
  const parts = new Parts()
  makeCourt(parts, venueFor({} as HTMLCanvasElement, {}))
  const root = parts.build()
  const mat = root.getObjectByName('floor') as InstancedMesh
  expect(mat.count).toBe(1)
  expect(mat.receiveShadow).toBe(true)
  const matrix = new Matrix4()
  mat.getMatrixAt(0, matrix)
  const { position, normal, uv } = mat.geometry.attributes
  const indices = mat.geometry.index!.array
  const points = Array.from({ length: position.count }, (_, i) =>
    new Vector3().fromBufferAttribute(position, i).applyMatrix4(matrix),
  )
  expect(indices.length / 3).toBeLessThan(200)
  // Count directed edges by location to include vertices split for hard normals.
  const edges = new Map<string, number>()
  for (let i = 0; i < indices.length; i += 3) {
    for (let j = 0; j < 3; j++) {
      const a = points[indices[i + j]]!.toArray().join()
      const b = points[indices[i + ((j + 1) % 3)]]!.toArray().join()
      const pair = a < b ? a + '/' + b : b + '/' + a
      edges.set(pair, (edges.get(pair) ?? 0) + (a < b ? 1 : -1))
    }
  }
  expect(edges.size).toBe(indices.length / 2)
  expect([...edges.values()].every((balance) => balance === 0)).toBe(true)
  for (const end of [-1, 1]) {
    const top = points.filter(({ x, y, z }, i) => {
      if (normal.getY(i) <= 0 || Math.sign(z) !== end) return false
      expect(uv.getX(i)).toBeCloseTo(0.5 + x / 8.55, 6)
      expect(uv.getY(i)).toBeCloseTo(0.5 - z / 15.55, 6)
      expect(y).toBeLessThanOrEqual(1e-8)
      expect(y).toBeGreaterThan(-0.0005)
      return true
    })
    for (const x of [-2.52, -0.84, 0.84, 2.52]) {
      const seam = top.find((p) => Math.abs(p.x - x) < 1e-5)
      expect(seam).toBeDefined()
      expect(seam!.y).toBeLessThan(-0.0001)
    }
    expect(top.filter((p) => p.y < -1e-7 && Math.abs(p.x) < 0.82)).toHaveLength(0)
  }
})

it('keeps repeatable, sparse scuffs in separate footwork lanes on both halves', () => {
  const width = 512
  const height = 1024
  // Isolate the effect of foot traffic from the table and boundary occlusion.
  function wear() {
    const map = new Uint8Array(width * height * 2)
    for (let i = 0; i < map.length; i += 2) {
      map[i] = 225
      map[i + 1] = 96
    }
    applyScuffs(map, width, height)
    return map
  }
  const first = wear()
  const second = wear()
  expect(first.every((value, i) => value === second[i])).toBe(true)
  let mirrored = 0
  for (const end of [0, height / 2]) {
    let dark = 0
    let pale = 0
    let touched = 0
    let outside = 0
    for (let row = end; row < end + height / 2; row++) {
      const z = Math.abs(((row + 0.5) / height - 0.5) * 15.55)
      for (let col = 0; col < width; col++) {
        const i = 2 * (row * width + col)
        const r = first[i]!
        const g = first[i + 1]!
        if (r === 225 && g === 96) continue
        touched++
        if (r < 225 && g < 96) dark++
        if (r > 225 && g > 96) pale++
        if (r === first[2 * ((height - row - 1) * width + col)]) mirrored++
        const x = Math.abs(((col + 0.5) / width - 0.5) * 8.55)
        if (x > 2.2 || z < 1.37 || z > 3.55 || r < 150 || g < 28 || g > 172) outside++
      }
    }
    expect(outside).toBe(0)
    expect(dark).toBeGreaterThan(500)
    expect(pale).toBeGreaterThan(100)
    expect(touched).toBeLessThan(width * height * 0.008)
  }
  expect(mirrored).toBeLessThan(600)
})

it('binds filtered grain and paint once across recompiles and releases both at teardown', () => {
  const mat = sportsFloor()
  function compile() {
    const shader = { ...ShaderLib.standard, uniforms: {} } as Parameters<typeof mat.onBeforeCompile>[0]
    mat.onBeforeCompile(shader, {} as WebGLRenderer)
    return shader.uniforms
  }
  const uniforms = compile()
  const restored = compile()
  const grain = uniforms.floorGrain.value as DataTexture
  const ink = uniforms.floorPrint.value as DataTexture
  expect(restored.floorPrint.value).toBe(ink)
  expect(restored.floorGrain.value).toBe(grain)
  expect(grain.format).toBe(RGFormat)
  expect(grain.wrapS).toBe(RepeatWrapping)
  expect(grain.wrapT).toBe(RepeatWrapping)
  expect(grain.generateMipmaps).toBe(true)
  const { data, width, height } = grain.image
  expect(data.byteLength).toBeLessThanOrEqual(32 * 1024)
  // A wrapped height derivative has zero net slope through each row or
  // column to within the rounding error of the two unsigned channels.
  let variation = 0
  for (let row = 0; row < height; row++) {
    let u = 0
    let v = 0
    for (let col = 0; col < width; col++) {
      const slope = data[2 * (row * width + col)]! - 127.5
      u += slope
      v += data[2 * (col * width + row) + 1]! - 127.5
      variation += Math.abs(slope)
    }
    expect(Math.abs(u / width)).toBeLessThan(0.5)
    expect(Math.abs(v / height)).toBeLessThan(0.5)
  }
  expect(variation / (width * height)).toBeGreaterThan(20)
  const releases = [grain, ink, mat.map!].map((texture) => vi.spyOn(texture, 'dispose'))
  mat.dispose()
  for (const release of releases) expect(release).toHaveBeenCalledTimes(1)
})
