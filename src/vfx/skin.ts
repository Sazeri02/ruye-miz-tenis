import {
  IcosahedronGeometry, InstancedMesh, Matrix4, MeshPhysicalMaterial, Object3D, Vector3,
  type Scene, type SkinnedMesh,
} from 'three';
import type { EffectsFrame } from './layer';

// In the character rig's head bind space, select only forward-facing forehead
// triangles. Use surface points on actual triangles so the drops cannot hover
// above a faceted model. Unknown rigs and missing skin resolve to no effect.
function sampleSkin(skin: SkinnedMesh, side: number) {
  const joint = skin.skeleton.bones.findIndex(b => b.name === 'head');
  const index = skin.geometry.index;
  const position = skin.geometry.getAttribute('position');
  const weights = skin.geometry.getAttribute('skinWeight');
  const joints = skin.geometry.getAttribute('skinIndex');
  if (joint < 0 || !index || !position || !weights || !joints) return;
  const bind = new Matrix4().multiplyMatrices(skin.skeleton.boneInverses[joint], skin.bindMatrix);
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const normal = new Vector3(), up = new Vector3(0, 0, 1);
  const pose = new Object3D();
  const samples: Matrix4[] = [];
  let seed = side + 1;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function read(vertex: number, target: Vector3) {
    if (joints.getX(vertex) !== joint || weights.getX(vertex) < 0.999) return false;
    target.fromBufferAttribute(position, vertex).applyMatrix4(bind);
    return true;
  }
  for (let i = 0; i < index.count; i += 3) {
    if (!read(index.getX(i), a) || !read(index.getX(i + 1), b) || !read(index.getX(i + 2), c)) continue;
    // Uniform area sampling in barycentric coordinates avoids following the
    // head mesh's latitude rings. Every point stays within its skin triangle.
    const u = Math.sqrt(random());
    const v = random();
    pose.position.copy(a).multiplyScalar(1 - u)
      .addScaledVector(b, u * (1 - v)).addScaledVector(c, u * v);
    const { x, y, z } = pose.position;
    if (y < 0.099 || y > 0.112 || z < 0.056 || Math.abs(x) > 0.044) continue;
    normal.crossVectors(b.sub(a), c.sub(a)).normalize();
    if (normal.z < 0.5) continue;
    if (samples.some(({ elements: m }) =>
      (x - m[12]) ** 2 + (y - m[13]) ** 2 + (z - m[14]) ** 2 < 0.003 ** 2)) continue;
    const radius = 0.00046 + random() * 0.00062;
    pose.scale.set(radius, radius * 1.15, radius * 0.65);
    pose.quaternion.setFromUnitVectors(up, normal);
    pose.updateMatrix();
    samples.push(pose.matrix.clone());
  }
  if (!samples.length) return;
  // A stable shuffled order avoids a band forming across the brow as load grows.
  for (let i = samples.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [samples[i], samples[j]] = [samples[j], samples[i]];
  }
  const count = Math.min(12, samples.length);
  const beads = new InstancedMesh(new IcosahedronGeometry(1, 1),
    new MeshPhysicalMaterial({
      color: 0xc2b8aa, roughness: 0.12, ior: 1.33, transparent: true,
      opacity: 0.32, depthWrite: false,
    }), count);
  beads.name = 'vfx.skinSweat';
  for (let i = 0; i < count; i++) beads.setMatrixAt(i, samples[i]);
  const head = skin.skeleton.bones[joint];
  head.add(beads);
  beads.visible = false;
  const centre = new Vector3();
  function update(frame: EffectsFrame, load: number) {
    beads.visible = false;
    const { camera, height } = frame;
    if (!camera || !height || frame.lowPower || frame.reducedMotion || load < 0.16 || !skin.visible) return;
    head.getWorldPosition(centre).applyMatrix4(camera.matrixWorldInverse);
    if (centre.z >= 0) return;
    const pixelsPerMetre = height * camera.projectionMatrix.elements[5] * 0.5 / -centre.z;
    if (pixelsPerMetre <= 650) return;
    // Fade before culling to prevent a simultaneous sparkle across the brow
    // during the broadcast camera's post-point dolly.
    const t = Math.min(1, (pixelsPerMetre - 650) / 550);
    beads.material.opacity = 0.32 * t * t * (3 - 2 * t);
    beads.count = Math.ceil(count * load);
    beads.visible = true;
  }
  function dispose() {
    beads.removeFromParent();
    beads.dispose();
    beads.geometry.dispose();
    beads.material.dispose();
  }
  return { update, dispose, hide() { beads.visible = false; } };
}

export function athleteDetail(scene: Scene, side: number) {
  const skin = scene.getObjectByName('athlete-' + side)?.getObjectByName('skin') as SkinnedMesh | undefined;
  const binding = skin?.isSkinnedMesh ? sampleSkin(skin, side) : undefined;
  let time = -Infinity, load = 0;
  function level(now: number) {
    return load * Math.exp(-Math.max(0, now - time) / 90);
  }
  return {
    strike(now: number, speed: number) {
      if (!binding || now <= time || !Number.isFinite(now + speed)) return;
      load = Math.min(1, level(now) + Math.max(0, Math.min(1, speed / 15)) * 0.09);
      time = now;
    },
    update(frame: EffectsFrame) { binding?.update(frame, level(frame.time)); },
    reset() {
      binding?.hide();
      time = -Infinity;
      load = 0;
    },
    dispose() { binding?.dispose(); },
  };
}
