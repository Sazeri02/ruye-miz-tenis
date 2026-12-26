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

  function reset() {
    if (expires !== -Infinity) for (const p of particles) p.start = -Infinity;
    expires = -Infinity;
    mesh.visible = false;
    mesh.count = cursor = 0;
  }
  reset();

  function emit(event: Emission, time: number) {
    const { origin, velocity, strength } = event;
    const speed = Math.hypot(velocity.x, velocity.y, velocity.z);
    if (!Number.isFinite(origin.x + origin.y + origin.z + speed + time + strength)
      || strength < 0.45 || speed < 1.3 || (!sweat && Math.abs(origin.y) > 0.04)) return;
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
      p.radius = sweat ? 0.00055 + random() * 0.00065 : 0.0006 + random() * 0.0008;
      p.origin.set(origin.x, sweat ? origin.y : 0.002, origin.z);
      p.velocity.set(velocity.x, sweat ? velocity.y : 0, velocity.z)
        .clampLength(0, 5).multiplyScalar(sweat ? 0.35 + random() * 0.35 : 0.06)
        .add(direction.set(random() - 0.5, 0.18 + random() * 0.44, random() - 0.5));
    }
  }

  function update(time: number) {
    if (time >= expires) {
      if (mesh.count) {
        mesh.count = 0;
        mesh.visible = false;
      }
      return;
    }
    let count = 0;
    const gravity = sweat ? 9.81 : 3.6;
    for (const p of particles) {
      const age = time - p.start;
      if (age < 0 || age >= p.life) continue;
      transform.position.copy(p.origin).addScaledVector(p.velocity, age);
      transform.position.y -= 0.5 * gravity * age * age;
      if (transform.position.y < p.radius) continue;
      const r = p.radius * Math.min(1, (1 - age / p.life) * 2.5);
      direction.copy(p.velocity);
      direction.y -= gravity * age;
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
