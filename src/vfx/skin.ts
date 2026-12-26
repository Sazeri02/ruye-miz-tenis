import {
  AdditiveBlending, DynamicDrawUsage, Frustum, Sphere, IcosahedronGeometry, InstancedMesh, MathUtils, Matrix4, MeshPhysicalMaterial, Object3D, Vector3,
  type BufferAttribute, type InterleavedBufferAttribute, type Scene, type SkinnedMesh,
} from 'three';
import { skinFilm } from './film';
import type { EffectsFrame } from './layer';

const moistureOnset = 0.16;
const coolingSeconds = 90;
const resolvedCoat = 730;

function hasClearcoat(skin: SkinnedMesh) {
  return skin.material instanceof MeshPhysicalMaterial && skin.material.clearcoat > 0;
}

function revision(attribute: BufferAttribute | InterleavedBufferAttribute) {
  return 'data' in attribute ? attribute.data.version : attribute.version;
}

// In the character rig's head bind space, select only forward-facing forehead
// triangles. Use surface points on actual triangles so the drops cannot hover
// above a faceted model. Unknown rigs and missing skin resolve to no effect.
function scanSkin(skin: SkinnedMesh, side: number, joint: number, bind: Matrix4) {
  const index = skin.geometry.index;
  const position = skin.geometry.getAttribute('position');
  const weights = skin.geometry.getAttribute('skinWeight');
  const joints = skin.geometry.getAttribute('skinIndex');
  if (joint < 0 || !index || !skin.geometry.getAttribute('normal') || !position || !weights || !joints) return;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const normal = new Vector3(), up = new Vector3(0, 0, 1);
  const pose = new Object3D();

  let seed = side + 1;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  // Classify each shared vertex once. Reject triangles wholly above or
  // below the brow before transforming their three positions and normals.
  const low = 0.099, high = 0.112;
  // Seed sites in head space, independently of mesh tessellation and index
  // order. The compact rig must keep the same sites when the viewport rotates.
  const sites: { x: number; y: number; radius: number; transform?: Matrix4 }[] = [];
  for (let i = 0; i < 96 && sites.length < 36; i++) {
    const x = (random() - 0.5) * 0.084;
    const y = low + random() * (high - low);
    if (sites.some(p => (p.x - x) ** 2 + (p.y - y) ** 2 < 0.003 ** 2)) continue;
    sites.push({ x, y, radius: 0.00046 + random() * 0.00062 });
  }
  const masks = new Uint8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    // Skinning slots need not be sorted. The blended neck mesh stores
    // fully head-bound forehead vertices in the second influence.
    let attached = 0;
    for (let k = 0; k < joints.itemSize; k++) {
      if (joints.getComponent(i, k) === joint) attached += weights.getComponent(i, k);
    }
    if (!(attached >= 0.999)) continue;
    const y = a.fromBufferAttribute(position, i).applyMatrix4(bind).y;
    masks[i] = y < low ? 1 : y > high ? 2 : 3;
  }
  for (let i = 0; i < index.count; i += 3) {
    const ia = index.getX(i), ib = index.getX(i + 1), ic = index.getX(i + 2);
    if (!masks[ia] || !masks[ib] || !masks[ic]) continue;
    if ((masks[ia] | masks[ib] | masks[ic]) !== 3) continue;
    a.fromBufferAttribute(position, ia).applyMatrix4(bind);
    b.fromBufferAttribute(position, ib).applyMatrix4(bind);
    c.fromBufferAttribute(position, ic).applyMatrix4(bind);
    normal.crossVectors(b.sub(a), c.sub(a));
    const determinant = normal.z;
    if (determinant <= 1e-12 || normal.normalize().z < 0.5) continue;
    // Project along the forward axis onto the real triangle using barycentric
    // coordinates. Only the depth changes as skin resolution changes.
    for (const site of sites) {
      const { x, y, radius } = site;
      const u = ((x - a.x) * c.y - (y - a.y) * c.x) / determinant;
      const v = ((y - a.y) * b.x - (x - a.x) * b.y) / determinant;
      if (u < 0 || v < 0 || u + v > 1) continue;
      const z = a.z + u * b.z + v * c.z;
      if (z < 0.056 || (site.transform && site.transform.elements[14] >= z)) continue;
      pose.position.set(x, y, z);
      pose.scale.set(radius, radius * 1.15, radius * 0.65);
      pose.quaternion.setFromUnitVectors(up, normal);
      pose.updateMatrix();
      site.transform = pose.matrix.clone();
    }
  }
  const samples = sites.flatMap(site => site.transform ?? []);
  if (!samples.length) return;
  const attributes = [index, position, weights, joints];
  const versions = attributes.map(revision);
  const valid = (g: SkinnedMesh['geometry'], transform: Matrix4) =>
    g.index === index && g.attributes.position === position && g.attributes.skinWeight === weights &&
    g.attributes.skinIndex === joints && !!g.attributes.normal && bind.equals(transform) &&
    attributes.every((attr, i) => revision(attr) === versions[i]);
  return { valid, samples: samples.slice(0, 12), masks };
}

function sampleSkin(skin: SkinnedMesh, side: number, joint: number, hasCoat: boolean,
                    cache: WeakMap<SkinnedMesh['geometry'], ReturnType<typeof scanSkin>>) {
  // Only retain CPU sites for this athlete. GPU geometry and materials are
  // still disposed on reset, cooling and media preference changes.
  const bind = new Matrix4().multiplyMatrices(skin.skeleton.boneInverses[joint], skin.bindMatrix);
  const source = skin.geometry;
  let scanned = cache.get(source);
  if (!scanned?.valid(source, bind)) {
    scanned = scanSkin(skin, side, joint, bind);
    if (!scanned) return;
    cache.set(source, scanned);
  }
  const { samples, masks } = scanned;
  const count = samples.length;
  // Water reflects incident light while the athlete's own skin supplies
  // the diffuse response. Never paint a second skin tone over the face.
  const beads = new InstancedMesh(new IcosahedronGeometry(1, 1),
    new MeshPhysicalMaterial({
      color: 0x000000, blending: AdditiveBlending, roughness: 0.26, ior: 1.33, transparent: true,
      opacity: 0.32, depthWrite: false,
    }), count);
  beads.name = 'vfx.skinSweat';
  for (let i = 0; i < count; i++) beads.setMatrixAt(i, samples[i]);
  // Bound every site at full size before the instance count begins changing.
  beads.computeBoundingSphere();
  beads.instanceMatrix.setUsage(DynamicDrawUsage);
  const growing = new Matrix4(), scale = new Vector3();
  let previousTail = -1, previousRadius = 1;
  const head = skin.skeleton.bones[joint];
  // The high-tier skin already handles the moisture film in its clearcoat.
  // Leave the broad response to that material and add discrete beads only.
  const film = hasCoat ? undefined : skinFilm(skin, bind, masks);
  head.add(beads);
  if (film) head.add(film);
  beads.visible = false;
  function hide() {
    beads.visible = false;
    if (film) film.visible = false;
  }
  function update(pixelsPerMetre: number, load: number) {
    hide();
    if (load < moistureOnset) return;
    if (pixelsPerMetre <= 360) return;
    const onset = MathUtils.smoothstep(load, moistureOnset, 0.28);
    if (film) {
      const fade = Math.min(1, (pixelsPerMetre - 360) / 240);
      film.material.opacity = 0.73 * onset * load * fade * fade * (3 - 2 * fade);
      film.visible = true;
    }
    // With clearcoat the material already provides a broad reflection.
    // Resolve the separate beads only once a typical diameter (~1.4 mm)
    // spans a pixel. Broaden highlights until the glints are well sampled.
    const start = hasCoat ? resolvedCoat : 650;
    if (pixelsPerMetre <= start) return;
    // Fade before culling to prevent a simultaneous sparkle across the brow
    // during the broadcast camera's post-point dolly.
    const t = Math.min(1, (pixelsPerMetre - start) / (hasCoat ? 320 : 550));
    if (hasCoat) beads.material.roughness = 0.26 + 0.12 * (1 - MathUtils.smoothstep(pixelsPerMetre, resolvedCoat, 1100));
    beads.material.opacity = (hasCoat ? 0.66 : 0.32) * onset * t * t * (3 - 2 * t);
    // Grow only the newest drop. Restore the last one before advancing so
    // that a seek, frame skip or cooling interval produces the same sizes.
    const filled = count * load;
    beads.count = Math.ceil(filled);
    const tail = beads.count - 1;
    const radius = Math.max(0.001, MathUtils.smoothstep(filled - tail, 0, 0.8));
    // A held replay can change the camera and opacity without changing any
    // head-local transforms. Upload only if a site actually changes size.
    if (tail !== previousTail || radius !== previousRadius) {
      const restore = previousTail >= 0 && tail !== previousTail && previousRadius !== 1;
      if (restore) beads.setMatrixAt(previousTail, samples[previousTail]);
      const resize = radius !== 1 || (tail === previousTail && previousRadius !== 1);
      if (resize) beads.setMatrixAt(tail, growing.copy(samples[tail]).scale(scale.setScalar(radius)));
      if (restore || resize) beads.instanceMatrix.needsUpdate = true;
      previousTail = tail;
      previousRadius = radius;
    }
    beads.visible = true;
  }
  function dispose() {
    film?.removeFromParent();
    film?.geometry.dispose();
    film?.material.dispose();
    beads.removeFromParent();
    beads.dispose();
    beads.geometry.dispose();
    beads.material.dispose();
  }
  return { update, dispose, hide };
}

export function athleteDetail(scene: Scene, side: number) {
  const skin = scene.getObjectByName('athlete-' + side)?.getObjectByName('skin') as SkinnedMesh | undefined;
  const centre = new Vector3(), forward = new Vector3(), viewer = new Vector3();
  const clip = new Matrix4(), frustum = new Frustum();
  // Include the full brow plus a safety margin for a head turning into frame.
  const bounds = new Sphere(new Vector3(), 0.21);
  const joint = skin?.skeleton?.bones.findIndex(b => b.name === 'head') ?? -1;
  const head = skin?.skeleton?.bones[joint];
  let geometry: SkinnedMesh['geometry'] | undefined;
  let coated = false;
  const cache = new WeakMap<SkinnedMesh['geometry'], ReturnType<typeof scanSkin>>();
  let binding: ReturnType<typeof sampleSkin>;
  // Explicit reviews sample earlier rallies without rewinding live effort.
  // Store an analytic envelope at each strike, never per rendered frame.
  const strikes = Array.from({ length: 32 }, () => ({
    time: -Infinity, expires: -Infinity, load: 0, pending: 0,
  }));
  let count = 0;
  function strikeAt(now: number) {
    const oldest = Math.max(0, count - strikes.length);
    for (let i = count - 1; i >= oldest; --i) {
      const entry = strikes[i % strikes.length];
      if (entry.time <= now) return entry;
    }
  }
  function level(entry: typeof strikes[number], now: number) {
    const dt = now - entry.time;
    return entry.load * Math.exp(-dt / coolingSeconds) - entry.pending * Math.exp(-dt / 0.8);
  }
  function unbind() {
    binding?.dispose();
    geometry = binding = undefined;
  }
  return {
    strike(now: number, speed: number) {
      if (!skin?.isSkinnedMesh || !Number.isFinite(now + speed)) return;
      const last = count ? strikes[(count - 1) % strikes.length] : undefined;
      if (last && now <= last.time) return;
      const visible = last ? level(last, now) : 0;
      const previous = last ? last.load * Math.exp(-(now - last.time) / coolingSeconds) : 0;
      const load = Math.min(1, previous + Math.max(0, Math.min(1, speed / 15)) * 0.09);
      const entry = strikes[count++ % strikes.length];
      entry.load = load;
      entry.pending = load - visible;
      entry.time = now;
      // Surface response never exceeds the decaying effort envelope.
      entry.expires = load <= moistureOnset ? -Infinity : now + coolingSeconds * Math.log(load / moistureOnset);
    },
    update(frame: EffectsFrame) {
      if (!skin?.isSkinnedMesh || !head || frame.lowPower || frame.reducedMotion) return unbind();
      const entry = strikeAt(frame.time);
      if (!entry || frame.time >= entry.expires) {
        if (frame.playbackRate !== undefined) return binding?.hide();
        return unbind();
      }
      const hasCoat = hasClearcoat(skin);
      if (geometry && (geometry !== skin.geometry || coated !== hasCoat)) unbind();
      const { camera, height } = frame;
      if (!camera || !height || !skin.visible) return binding?.hide();
      head.getWorldPosition(centre);
      // Behind a turning athlete both layers are hidden by the skull. Restrict
      // culling to a narrow rear cone so sideline angles still see the temple.
      forward.setFromMatrixColumn(head.matrixWorld, 2).normalize();
      viewer.setFromMatrixPosition(camera.matrixWorld).sub(centre).normalize();
      if (forward.dot(viewer) < -0.88) return binding?.hide();
      centre.applyMatrix4(camera.matrixWorldInverse);
      if (centre.z >= 0) return binding?.hide();
      const pixelsPerMetre = height * camera.projectionMatrix.elements[5] * 0.5 / -centre.z;
      // Prepare a little before the 360 px/m film fade on a dolly. In the
      // master shot the skin can stay unbound for the entire rally.
      // Clearcoated skin needs no film, so defer the scan until individual
      // droplets could actually contribute to this frame.
      if (pixelsPerMetre <= (hasCoat ? resolvedCoat : 280)) return binding?.hide();
      bounds.center.setFromMatrixPosition(head.matrixWorld);
      frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
      if (!frustum.intersectsSphere(bounds)) return binding?.hide();
      if (geometry !== skin.geometry) {
        geometry = skin.geometry;
        coated = hasCoat;
        binding = sampleSkin(skin, side, joint, coated, cache);
      }
      binding?.update(pixelsPerMetre, level(entry, frame.time));
    },
    reset() {
      unbind();
      count = 0;
    },
    dispose: unbind,
  };
}
