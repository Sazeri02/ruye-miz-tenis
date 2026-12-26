import { Matrix4, type PerspectiveCamera } from 'three';

// Centred 8-rook sequence. Every row and column receives exactly one sample.
export const offsets = [
  [1, -3], [-1, 3], [5, 1], [-5, -1],
  [3, 7], [-3, -7], [7, -5], [-7, 5],
] as const;

export type StillId = string | number;

/** A still ID is the caller's assertion that geometry, shading and lights have not changed. */
export class StillSequence {
  private readonly pose = new Matrix4();
  private readonly lens = new Matrix4();
  private readonly inverse = new Matrix4();
  private id?: StillId;
  private width = 0;
  private height = 0;
  count = 0;

  reset() { this.count = 0; }

  sample(camera: PerspectiveCamera, id: StillId, width: number, height: number, draw: () => void) {
    camera.updateWorldMatrix(true, false);
    if (this.id !== id || this.width !== width || this.height !== height ||
        !this.pose.equals(camera.matrixWorld) || !this.lens.equals(camera.projectionMatrix)) {
      this.reset();
      this.pose.copy(camera.matrixWorld);
      this.lens.copy(camera.projectionMatrix);
      this.id = id;
      this.width = width;
      this.height = height;
    }
    const offset = offsets[this.count];
    if (!offset) return;
    this.inverse.copy(camera.projectionMatrixInverse);
    try {
      // Shift the principal point in clip space. Preserve broadcast view offsets and zoom.
      const e = camera.projectionMatrix.elements;
      e[8] += offset[0] / (8 * width);
      e[9] += offset[1] / (8 * height);
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      draw();
      this.count++;
    } finally {
      camera.projectionMatrix.copy(this.lens);
      camera.projectionMatrixInverse.copy(this.inverse);
    }
  }
}
