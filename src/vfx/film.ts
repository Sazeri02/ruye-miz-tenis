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
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i), b = index.getX(i + 1), c = index.getX(i + 2);
    if (!masks[a] || !masks[b] || !masks[c]) continue;
    const before = xyz.length;
    for (let j = i; j < i + 3; j++) {
      const id = index.getX(j);
      point.fromBufferAttribute(pos, id).applyMatrix4(bind);
      if (point.y < 0.065 || point.y > 0.16 || point.z < 0.025) break;
      xyz.push(point.x, point.y, point.z);
    }
    if (xyz.length !== before + 9) { xyz.length = before; continue; }
    const start = rgba.length;
    let maximum = 0;
    for (let j = 0; j < 3; j++) {
      const { x, y, z } = point.fromArray(xyz, before + 3 * j);
      const alpha = smooth(y, 0.084, 0.103) * (1 - smooth(y, 0.107, 0.129)) *
        smooth(z, 0.046, 0.065) * (1 - smooth(Math.abs(x), 0.036, 0.065));
      maximum = Math.max(maximum, alpha);
      rgba.push(1, 1, 1, alpha);
    }
    if (!maximum) { xyz.length = before; rgba.length = start; continue; }
    for (let j = i; j < i + 3; j++) {
      normal.fromBufferAttribute(n, index.getX(j)).transformDirection(bind);
      normals.push(normal.x, normal.y, normal.z);
    }
  }
  const geometry = new BufferGeometry();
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
