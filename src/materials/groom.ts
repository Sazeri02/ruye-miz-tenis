import { Float32BufferAttribute, Vector3, type BufferGeometry } from 'three';

/**
 * Build a tangent frame for UV-free, indexed or unindexed hair. The local
 * growth axis is projected onto the scalp. In the crown region where that
 * projection vanishes, use the next most perpendicular reference axis.
 * Three applies the resulting tangents through the same skinning as normals.
 * Returns a new attribute without changing the supplied geometry.
 */
export function hairTangents(geometry: BufferGeometry, direction = new Vector3(0, 1, 0)) {
  const normals = geometry.getAttribute('normal');
  if (!normals || normals.itemSize !== 3) throw new Error('Hair requires three-component normals');
  if (!(direction.lengthSq() > 0) || !Number.isFinite(direction.lengthSq())) {
    throw new RangeError('Hair direction must be finite and nonzero');
  }
  const axis = direction.clone().normalize();
  const normal = new Vector3();
  const tangent = new Vector3();
  const data = new Float32Array(normals.count * 4);
  for (let i = 0; i < normals.count; i++) {
    normal.fromBufferAttribute(normals, i).normalize();
    tangent.copy(axis).addScaledVector(normal, -normal.dot(axis));
    if (tangent.lengthSq() < 0.0001) {
      // Avoid a zero-length frame at poles parallel to the growth axis.
      if (Math.abs(normal.z) < 0.8) tangent.set(0, 0, 1);
      else tangent.set(1, 0, 0);
      tangent.addScaledVector(normal, -normal.dot(tangent));
    }
    tangent.normalize().toArray(data, i * 4);
    data[i * 4 + 3] = 1;
  }
  return new Float32BufferAttribute(data, 4);
}

/** Fit a constant twist (radians per metre) to the combed bind tangents.
 * A least-squares fit weights the stable outer locks rather than poles or
 * horizontal tips. The fallback is the original uncombed fibre sweep. */
export function combTwist(geometry: BufferGeometry) {
  const position = geometry.getAttribute('position');
  const tangent = geometry.getAttribute('tangent');
  if (!position || !tangent || tangent.count !== position.count) return -214 / 173;
  let cross = 0, norm = 0;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    const ty = tangent.getY(i);
    // d(angle)/ds = (z dx/ds - x dz/ds) / (x² + z²).
    cross += (z * tangent.getX(i) - x * tangent.getZ(i)) * ty;
    norm += (x*x + z*z) * ty * ty;
  }
  return norm > 1e-8 ? Math.max(-8, Math.min(8, cross / norm)) : -214 / 173;
}
