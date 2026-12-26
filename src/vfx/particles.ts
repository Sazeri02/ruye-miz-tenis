import {
  DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, MeshStandardMaterial,
  Object3D, Vector3,
} from 'three';

export interface Emission {
  /** World space in metres, Y up. Shoe scuffs originate at the floor. */
  origin: Readonly<{ x: number; y: number; z: number }>;
  velocity: Readonly<{ x: number; y: number; z: number }>;
  /** Emit only for a confirmed shoe slide on a dusty surface or sweat shed by an athlete. */
  kind: 'shoe' | 'sweat';
  strength: number;
  seed: number;
}

const up = new Vector3(0, 1, 0);
const capacity = 24;

export function createEmitter(kind: Emission['kind']) {
  const sweat = kind === 'sweat';
  const mesh = new InstancedMesh(new IcosahedronGeometry(1, sweat ? 1 : 0),
    new MeshStandardMaterial({
      color: sweat ? 0xcadce2 : 0xb7aaa0,
      roughness: sweat ? 0.09 : 1,
      transparent: true, opacity: sweat ? 0.45 : 0.23, depthWrite: false,
    }), capacity);
  mesh.name = 'vfx.' + kind;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = false;
  const particles = Array.from({ length: capacity }, () => ({
    origin: new Vector3(), velocity: new Vector3(), start: -Infinity, life: 0, radius: 0,
  }));
  const transform = new Object3D();
  const direction = new Vector3();
  let cursor = 0;
  let expires = -Infinity;
  let sampled = NaN;

  function reset() {
    if (expires !== -Infinity) for (const p of particles) p.start = -Infinity;
    sampled = NaN;
    expires = -Infinity;
    mesh.visible = false;
    mesh.count = cursor = 0;
  }
  reset();

  function emit(event: Emission, time: number) {
    const { origin, velocity, strength } = event;
    // A vertical foot plant has no sliding contact patch.
    const speed = Math.hypot(velocity.x, sweat ? velocity.y : 0, velocity.z);
    if (!Number.isFinite(origin.x + origin.y + origin.z + speed + time + strength)
      || strength < 0.45 || speed < 1.3 || (!sweat && Math.abs(origin.y) > 0.04)) return;
    sampled = NaN;
    let seed = event.seed | 0;
    function random() {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    }
    const count = Math.round(Math.min(strength, 1) * (sweat ? 4 : 7));
    for (let i = 0; i < count; i++) {
      const p = particles[cursor]!;
      cursor = (cursor + 1) % capacity;
      p.start = time;
      p.life = sweat ? 0.18 + random() * 0.18 : 0.09 + random() * 0.14;
      expires = Math.max(expires, p.start + p.life);
      p.radius = sweat ? 0.00055 + random() * 0.00065 : 0.00025 + random() * 0.0004;
      p.origin.set(origin.x, sweat ? origin.y : p.radius, origin.z);
      if (!sweat) {
        // Spread grains over a narrow strip of the outsole, in slip space.
        // Stratifying along the slip direction prevents a bright clump on frame zero.
        const along = ((i + random()) / count - 0.5) * 0.042;
        const across = (random() - 0.5) * 0.016;
        p.origin.x += (velocity.x * along - velocity.z * across) / speed;
        p.origin.z += (velocity.z * along + velocity.x * across) / speed;
      }
      p.velocity.set(velocity.x, sweat ? velocity.y : 0, velocity.z)
        .clampLength(0, 5).multiplyScalar(sweat ? 0.35 + random() * 0.35 : 0.06)
        .add(direction.set(random() - 0.5, 0.18 + random() * 0.44, random() - 0.5));
      if (!sweat) {
        p.velocity.x *= 0.6;
        p.velocity.z *= 0.6;
        p.velocity.y = 0.32 + random() * 0.19;
      }
    }
  }

  function update(time: number) {
    // A held frame can be redrawn at display rate. World transforms stay
    // constant even if the viewer moves the camera around this sample.
    if (sampled === time) return;
    sampled = time;
    if (time >= expires) {
      if (mesh.count) {
        mesh.count = 0;
        mesh.visible = false;
      }
      return;
    }
    let count = 0;
    const gravity = 9.81;
    const drag = 6;
    for (const p of particles) {
      const age = time - p.start;
      if (age < 0 || age >= p.life) continue;
      // Closed-form linear drag for light grains. Water follows a short
      // ballistic arc. Both are sampled at simulation time, independent of FPS.
      const decay = sweat ? 1 : Math.exp(-drag * age);
      const travel = sweat ? age : (1 - decay) / drag;
      transform.position.copy(p.origin).addScaledVector(p.velocity, travel);
      transform.position.y -= gravity * (sweat ? 0.5 * age * age : (age - travel) / drag);
      if (transform.position.y < p.radius) continue;
      const r = p.radius * Math.min(1, (1 - age / p.life) * 2.5);
      direction.copy(p.velocity).multiplyScalar(decay);
      direction.y -= gravity * travel;
      transform.scale.set(r, r + Math.min(1.2, direction.length() * 0.38) * r, r);
      transform.quaternion.setFromUnitVectors(up, direction.normalize());
      transform.updateMatrix();
      mesh.setMatrixAt(count++, transform.matrix);
    }
    mesh.count = count;
    mesh.visible = count > 0;
    if (count) mesh.instanceMatrix.needsUpdate = true;
  }
  return { mesh, emit, update, reset, dispose() {
    mesh.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  } };
}
