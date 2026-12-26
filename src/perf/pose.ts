import { Skeleton, type SkinnedMesh } from 'three';
import type { StudioContext } from '../contracts';

/**
 * Three r180 marks the palette texture dirty on every Skeleton.update(), even
 * for a stopped pose. Temporarily memoize only standard skeletons with an
 * allocated palette. Never modify the prototype, texture versions or rig.
 */
export function retainPalette(skeleton: Skeleton) {
  if (skeleton.update !== Skeleton.prototype.update || Object.hasOwn(skeleton, 'update') ||
      !Object.isExtensible(skeleton) || !skeleton.boneTexture || !skeleton.bones.length ||
      skeleton.bones.length > 256 || skeleton.bones.length !== skeleton.boneInverses.length) return;
  const count = skeleton.bones.length;
  // A stopped IK solver can renormalize the same rotation on each draw.
  // Compare against the last *uploaded* pose, never the previous sample.
  // Keep bind matrices exact and invalidate non-finite world transforms.
  const worldTolerance = 1e-12;
  const snapshot = new Float64Array(32 * count);
  const original = skeleton.update;
  let texture = skeleton.boneTexture;
  let version = -1;
  let closed = false;
  function update(this: Skeleton) {
    if (closed || this !== skeleton || !this.boneTexture || this.bones.length !== count ||
        this.boneInverses.length !== count || this.boneTexture.image.data !== this.boneMatrices) {
      version = -1;
      original.call(this);
      return;
    }
    let changed = texture !== this.boneTexture || version !== this.boneTexture.version;
    for (let i = 0; i < count; i++) {
      const world = this.bones[i]?.matrixWorld.elements;
      const inverse = this.boneInverses[i]?.elements;
      if (!world || !inverse) {
        version = -1;
        original.call(this);
        return;
      }
      const offset = i * 32;
      if (!changed) for (let j = 0; j < 16; j++) {
        if (!(Math.abs(world[j]! - snapshot[offset+j]!) <= worldTolerance) ||
            inverse[j] !== snapshot[offset+16+j]) {
          changed = true;
          break;
        }
      }
      if (changed) {
        snapshot.set(world, offset);
        snapshot.set(inverse, offset + 16);
      }
    }
    if (!changed) return;
    original.call(this);
    texture = this.boneTexture;
    version = texture.version;
  }
  skeleton.update = update;
  return () => {
    closed = true;
    if (skeleton.update === update) Reflect.deleteProperty(skeleton, 'update');
  };
}

export function pausedPalettes(ctx: StudioContext) {
  let pausedTick: number | undefined;
  const release: Array<() => void> = [];
  function clear() {
    if (pausedTick === undefined) return;
    for (const restore of release) restore();
    release.length = 0;
    pausedTick = undefined;
  }
  function frame(tick: number, dt: number) {
    if (dt !== 0 || ctx.canvas.dataset?.paused !== 'true' ||
        Number(ctx.canvas.dataset.presented) !== tick) {
      clear();
      return;
    }
    if (pausedTick === tick) return;
    clear();
    pausedTick = tick;
    ctx.scene?.traverseVisible(object => {
      const mesh = object as SkinnedMesh;
      if (!mesh.isSkinnedMesh || !mesh.skeleton) return;
      const restore = retainPalette(mesh.skeleton);
      if (restore) release.push(restore);
    });
  }
  return { frame, clear };
}
