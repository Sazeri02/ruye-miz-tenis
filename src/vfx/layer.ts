import type { Snapshot } from '../contracts';
import { type PerspectiveCamera, Group, Mesh, PlaneGeometry, ShaderMaterial } from 'three';
import { createExposure, type Motion } from './exposure';
import { createEmitter, type Emission } from './particles';

export type { Motion, Emission };

export interface EffectsFrame {
  /** Monotonic simulation seconds. A backwards seek clears transient effects. */
  time: number;
  ball?: Motion;
  /** Zero holds a sharp impact. One exposes the entire trailing half. */
  shutterRelease?: number;
  players?: Snapshot['players'];
  /** Optional previous native pose, exactly one tick prior. */
  preceding?: Snapshot['players'];
  camera?: PerspectiveCamera;
  /** Drawing buffer height, after resolution scaling. */
  height?: number;
  /** Layout height in CSS pixels, stable during adaptive resolution changes. */
  displayHeight?: number;
  /** Zero for a held replay, 0.25 for quarter speed. */
  playbackRate?: number;
  /** Disable all motion cues, including crowd animation and dip transitions. */
  reducedMotion?: boolean;
  /** Skip particles on constrained devices. */
  lowPower?: boolean;
  /** Only set for an explicit replay cut. Normalised progress from 0 to 1. */
  dip?: number;
}

export function createEffects(onCrowd?: (intensity: number) => void) {
  const root = new Group();
  root.name = 'vfx';
  const exposure = createExposure();
  const sweat = createEmitter('sweat');
  const shoe = createEmitter('shoe');
  const dip = new Mesh(new PlaneGeometry(2, 2), new ShaderMaterial({
    uniforms: { opacity: { value: 0 } },
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
    fragmentShader: 'uniform float opacity; void main() { gl_FragColor = vec4(0.,0.,0.,opacity); }',
  }));
  dip.name = 'vfx.replayDip';
  dip.visible = dip.frustumCulled = false;
  dip.renderOrder = 10000;
  root.add(exposure.mesh, sweat.mesh, shoe.mesh, dip);
  let lastTime = -Infinity, reviewTime = -Infinity;
  let pointTime = -Infinity;
  let excitement = 0;
  let crowd = 0;
  let disposed = false;

  function setCrowd(value: number) {
    if (value === crowd) return;
    crowd = value;
    onCrowd?.(value);
  }

  function reset() {
    lastTime = reviewTime = pointTime = -Infinity;
    excitement = 0;
    setCrowd(0);
    shoe.reset();
    sweat.reset();
    exposure.reset();
    exposure.mesh.visible = dip.visible = false;
  }

  function point(time: number, intensity = 0.7) {
    if (disposed || !Number.isFinite(time + intensity) || time < pointTime) return;
    if (time === pointTime) intensity = Math.max(excitement, intensity);
    pointTime = time;
    excitement = Math.max(0, Math.min(1, intensity));
  }

  function emit(event: Emission, time: number) {
    if (disposed) return;
    (event.kind === 'sweat' ? sweat : shoe).emit(event, time);
  }

  function update(frame: EffectsFrame) {
    if (disposed) return;
    const { time, ball, playbackRate, reducedMotion, lowPower, dip: progress } = frame;
    if (!Number.isFinite(time) || reducedMotion) return reset();
    // Camera derivatives must never cross an edit. Preserve the held live
    // point envelope when the replay samples an earlier part of the rally.
    if (playbackRate !== undefined) {
      if (reviewTime === -Infinity || time < reviewTime) exposure.reset();
      reviewTime = time;
    } else {
      if (reviewTime !== -Infinity) exposure.reset();
      reviewTime = -Infinity;
      if (time < lastTime) reset();
      lastTime = time;
    }
    if (frame.height) frame.camera?.updateWorldMatrix(true, false);
    // Adaptive resolution may change between the update and presentation.
    // Threshold motion in displayed pixels when upscaling, while limiting
    // compensation on very small buffers to avoid sub-sample noise.
    const exposureHeight = frame.height
      ? Math.max(frame.height, Math.min(frame.height * 1.6, frame.displayHeight ?? 0))
      : frame.height;
    exposure.update(ball, playbackRate, frame.camera, exposureHeight, time, frame.players, frame.preceding, frame.shutterRelease);
    if (lowPower) {
      sweat.reset();
      shoe.reset();
    } else {
      sweat.update(time);
      shoe.update(time);
    }
    const age = time - pointTime - 0.12;
    const ramp = Math.min(1, Math.max(0, age / 0.24));
    const fall = Math.min(1, Math.max(0, (age - 0.35) / 1.7));
    setCrowd(excitement * ramp * ramp * (3 - 2 * ramp) * (1 - fall * fall * (3 - 2 * fall)));
    dip.visible = progress !== undefined && progress > 0 && progress < 1;
    if (dip.visible) dip.material.uniforms.opacity!.value = Math.sin(Math.PI * progress!) ** 2;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    reset();
    root.removeFromParent();
    root.clear();
    exposure.dispose();
    sweat.dispose();
    shoe.dispose();
    dip.geometry.dispose();
    dip.material.dispose();
  }

  return { root, update, point, emit, reset, dispose, get crowd() { return crowd; } };
}
