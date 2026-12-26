// Offline adapter for a static centred Three.js perspective camera. The
// numeric solver expects the vertical field after zoom at the capture size.
export function cameraParameters(camera, width, height) {
  if (!camera?.isPerspectiveCamera || !Number.isSafeInteger(width) ||
    !Number.isSafeInteger(height) || width <= 0 || height <= 0 ||
    Math.abs(width/height-camera.aspect) > 1e-7 || camera.view?.enabled ||
    camera.filmOffset !== 0 || !(camera.zoom > 0)) {
    throw Error('Expected a centred perspective camera matching the frame aspect')
  }
  camera.updateWorldMatrix(true, false)
  return [width, height, camera.getEffectiveFOV(), ...camera.matrixWorld.elements]
}
