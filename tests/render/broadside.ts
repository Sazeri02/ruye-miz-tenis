import { MathUtils, type PerspectiveCamera } from 'three';
import { TABLE } from '../../src/contracts';

// Static calibration only. Broadcast owns composition and motion in a match.
export function broadside(camera: PerspectiveCamera, width: number, height: number) {
  const distance = 7.5;
  const rise = 4.2;
  const range = Math.hypot(distance, rise);
  const closest = range - (TABLE.width / 2) * distance / range;
  const screenFraction = Math.min(.315 * (16 / 9) * height / width, .68);
  const focalPixels = screenFraction * width * closest / TABLE.length;
  camera.position.set(distance, TABLE.height + rise, 0);
  camera.lookAt(0, TABLE.height, 0);
  camera.fov = MathUtils.radToDeg(2 * Math.atan(.5 * height / focalPixels));
  camera.setViewOffset(width, height, 0, -.095 * height, width, height);
}
