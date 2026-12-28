import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { BroadcastRig } from '../../src/broadcast/camera';
import { TABLE } from '../../src/contracts';
import { BroadcastLens } from '../../src/render/lens';
import { settings } from '../../src/render/settings';

const ball = new Vector3(.17, 1.2, .68);
const aspect = 16 / 9;

function setup() {
  const motion = { matches: false };
  const lens = new BroadcastLens(motion);
  const camera = new BroadcastRig().frame({ shot: 'sideline' }, aspect);
  lens.frame(ball, 0, 0);
  lens.prepare(camera, 960, 540);
  return { camera, lens, motion };
}

describe('broadcast subject and exposure', () => {
  it('requires a directed match and leaves lower tiers on their existing paths', () => {
    expect(settings({ tier: 'high' }).broadcastLens).toBe(true);
    expect(settings({ tier: 'high', broadcastLens: false }).broadcastLens).toBe(false);
    for (const tier of ['low', 'medium'] as const)
      expect(settings({ tier, broadcastLens: true }).broadcastLens).toBe(false);
    const lens = new BroadcastLens();
    const camera = new PerspectiveCamera();
    lens.frame(ball, 0, 0);
    expect(lens.directed(camera)).toBe(false);
    new BroadcastRig(1, camera).frame({ shot: 'contact', ball, impact: ball, relativeTime: 0 }, aspect);
    expect(lens.directed(camera)).toBe(true);
    expect(camera.focus).toBeCloseTo(camera.position.distanceTo(ball));
  });

  it('uses the shifted projection and actual buffer to protect the sphere and VFX fringe', () => {
    const { camera, lens } = setup();
    camera.setViewOffset(960, 540, 22, -31, 960, 540);
    const before = camera.projectionMatrix.clone();
    lens.prepare(camera, 768, 432);
    const p = ball.clone().project(camera);
    const z = -ball.clone().applyMatrix4(camera.matrixWorldInverse).z;
    expect(lens.guard.x).toBeCloseTo((p.x + 1) * 384);
    expect(lens.guard.y).toBeCloseTo((p.y + 1) * 216);
    expect(lens.guard.z).toBeGreaterThan((TABLE.ballRadius + .013) * 216 * before.elements[5] / z);
    expect(camera.projectionMatrix.equals(before)).toBe(true);
    lens.frame(camera.position, 4, 1 / 60);
    lens.prepare(camera, 768, 432);
    expect(lens.guard.z).toBe(0);
  });

  it('reprojects the previous lens across skipped presentations using the entire interval', () => {
    const { camera, lens } = setup();
    const before = ball.clone().project(camera);
    lens.frame(ball, 4, 1 / 60);
    camera.rotateY(.01);
    lens.frame(ball, 8, 1 / 60);
    camera.setViewOffset(960, 540, 2, -1, 960, 540);
    lens.prepare(camera, 960, 540);
    const prior = ball.clone().applyMatrix4(camera.matrixWorldInverse).applyMatrix4(lens.priorClip);
    expect(prior.distanceTo(before)).toBeLessThan(1e-9);
    expect(lens.shutter).toBeCloseTo(30 / 320);
    lens.frame(ball, 12, 1 / 60);
    lens.prepare(camera, 960, 540);
    expect(lens.shutter).toBe(0);
  });

  it('holds focus on the winner when the director adds room beside the face', () => {
    const head = new Vector3(.22, 1.7, -2);
    const camera = new BroadcastRig().frame({
      shot: 'reaction', player: { x: .2, y: 0, z: -2 }, elapsed: 0, head,
    }, aspect);
    expect(camera.focus).toBeCloseTo(-head.clone().applyMatrix4(camera.matrixWorldInverse).z);
    expect(Math.abs(head.clone().project(camera).x)).toBeGreaterThan(.05);
  });

  it('limits the insert fringe to half the VFX screen travel and uses the short shutter', () => {
    const camera = new BroadcastRig().frame({ shot: 'contact', ball, impact: ball, relativeTime: 0 }, aspect);
    const lens = new BroadcastLens();
    lens.frame(ball, 10, 0);
    lens.prepare(camera, 640, 360);
    const radius = TABLE.ballRadius * 180 * camera.projectionMatrix.elements[5] / camera.focus;
    expect(lens.guard.z).toBeGreaterThan(radius + 360 * .009);
    expect(lens.guard.z).toBeLessThan(radius + 360 * .009 + 3);
    camera.rotateY(.005);
    lens.frame(ball, 11, 1 / 60);
    lens.prepare(camera, 640, 360);
    expect(lens.shutter).toBeCloseTo(60 / 800);
    camera.rotateY(.005);
    lens.frame(ball, 9, 1 / 60);
    lens.prepare(camera, 640, 360);
    expect(lens.shutter).toBe(0);
  });

  it('does not expose a clipping adjustment or CSS-only aspect change as zoom', () => {
    const { camera, lens } = setup();
    camera.near = .1;
    camera.far = 80;
    camera.updateProjectionMatrix();
    lens.frame(ball, 4, 1 / 60);
    lens.prepare(camera, 960, 540);
    expect(lens.shutter).toBe(0);
    camera.aspect *= .99;
    camera.updateProjectionMatrix();
    lens.frame(ball, 8, 1 / 60);
    lens.prepare(camera, 960, 540);
    expect(lens.shutter).toBe(0);
  });

  it.each(['cut', 'stall', 'pan jump', 'dolly jump', 'zoom', 'resize', 'offset', 'pause', 'reduced', 'reset'])(
    'discards camera motion across %s', reason => {
      const { camera, lens, motion } = setup();
      camera.rotateY(reason === 'pan jump' ? .8 : .01);
      if (reason === 'cut') camera.userData.broadcastShot = 'follow';
      if (reason === 'dolly jump') camera.position.z += .5;
      if (reason === 'zoom') camera.zoom = 2;
      if (reason === 'offset') camera.setViewOffset(960, 540, 100, 0, 960, 540);
      if (reason === 'reset') lens.reset();
      motion.matches = reason === 'reduced';
      camera.updateProjectionMatrix();
      lens.frame(ball, 4, reason === 'stall' ? .25 : 1 / 60);
      lens.prepare(camera, reason === 'resize' ? 800 : 960, 540, reason === 'pause');
      expect(lens.shutter).toBe(0);
    });
});
