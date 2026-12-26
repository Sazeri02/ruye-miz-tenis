import {
  AdditiveBlending, BufferGeometry, Float32BufferAttribute, MathUtils, Mesh,
  MeshPhysicalMaterial, Vector3, type Matrix4, type SkinnedMesh,
} from 'three';

// A thin coat of moisture follows the exact forehead triangles in head space.
// Fade its reflectance to zero at the temples and hairline. No texture, second
// face model or copy of the athlete's diffuse material is required.
export function skinFilm(skin: SkinnedMesh, bind: Matrix4, masks: Uint8Array) {
  const source = skin.geometry;
  const pos = source.getAttribute('position');
  const n = source.getAttribute('normal');
  const index = source.index!;
  const xyz: number[] = [], normals: number[] = [], rgba: number[] = [];
  const point = new Vector3(), normal = new Vector3();
  const smooth = MathUtils.smoothstep;
  // Store the mask once per candidate vertex, then reference it from
  // adjacent triangles. Preserve zero-weight neighbours for smooth edges.
  const weights = new Map<number, number>();
  for (let id = 0; id < masks.length; id++) {
    if (!masks[id]) continue;
    const { x, y, z } = point.fromBufferAttribute(pos, id).applyMatrix4(bind);
    if (y < 0.065 || y > 0.16 || z < 0.025) continue;
    weights.set(id, smooth(y, 0.084, 0.103) * (1 - smooth(y, 0.107, 0.129)) *
      smooth(z, 0.046, 0.065) * (1 - smooth(Math.abs(x), 0.036, 0.065)));
  }
  const triangles: number[] = [];
  const remap = new Map<number, number>();
  function vertex(id: number, weight: number) {
    const existing = remap.get(id);
    if (existing !== undefined) return existing;
    const next = remap.size;
    remap.set(id, next);
    point.fromBufferAttribute(pos, id).applyMatrix4(bind).toArray(xyz, 3 * next);
    normal.fromBufferAttribute(n, id).transformDirection(bind).toArray(normals, 3 * next);
    rgba.push(1, 1, 1, weight);
    return next;
  }
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (!masks[a] || !masks[b] || !masks[c]) continue;
    const u = weights.get(a), v = weights.get(b), w = weights.get(c);
    if (u === undefined || v === undefined || w === undefined || !(u || v || w)) continue;
    triangles.push(vertex(a, u), vertex(b, v), vertex(c, w));
  }
  const geometry = new BufferGeometry();
  geometry.setIndex(triangles);
  geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3));
  geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(rgba, 4));
  const film = new Mesh(geometry, new MeshPhysicalMaterial({
    color: 0x000000, blending: AdditiveBlending, roughness: 0.42, ior: 1.33, transparent: true,
    vertexColors: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
  }));
  film.name = 'vfx.skinFilm';
  film.visible = false;
  return film;
}
