import {
  AmbientLight, BoxGeometry, Color, DirectionalLight, Mesh, MeshStandardMaterial, PerspectiveCamera,
  SphereGeometry, Vector3, WebGLRenderer,
} from 'three';
import { TABLE } from '../../src/contracts';
import { fixture } from './fixture';

/** A repeatable scale check for a small broadcast feed. No external media. */
export function broadside(scale = 1) {
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(scale);
  renderer.setSize(640, 360);
  const camera = new PerspectiveCamera(25, 640 / 360, 0.04, 40);
  camera.position.set(11.4, 4, 0);
  camera.lookAt(0, 1.24, 0);
  camera.updateMatrixWorld();
  const { scene, position, velocity, fx, render } = fixture(undefined, camera, renderer.domElement);
  fx.resize!(640, 360, 1);
  scene.background = new Color(0x131921);
  const light = new DirectionalLight(0xfff8ef, 2);
  light.position.set(5, 9, -4);
  const ball = new Mesh(new SphereGeometry(TABLE.ballRadius, 32, 20),
    new MeshStandardMaterial({ color: 0xfffcf1, roughness: 0.46 }));
  const table = new Mesh(new BoxGeometry(TABLE.width, 0.05, TABLE.length),
    new MeshStandardMaterial({ color: 0x16466b }));
  table.position.y = TABLE.height - 0.025;
  scene.add(light, new AmbientLight(0xffffff, 1.2), ball, table);
  const edge = new Vector3(TABLE.width / 2, TABLE.height, TABLE.length / 2).project(camera);
  const tableFraction = Math.abs(edge.x);
  const gl = renderer.getContext();
  const data = new Uint8Array(24 * 24 * 4);
  const y = Math.round((1 + new Vector3(0, 1, 0).project(camera).y) * gl.drawingBufferHeight / 2);
  function read(speed: number) {
    velocity.x = 0;
    velocity.z = speed;
    ball.position.copy(position);
    render(1);
    renderer.render(scene, camera);
    gl.readPixels(gl.drawingBufferWidth / 2 - 12, y - 12, 24, 24, gl.RGBA, gl.UNSIGNED_BYTE, data);
    return data.filter((_, i) => i % 4 === 0);
  }
  let changed = 0, lostCore = 0, peak = 0;
  let drive = 0, fastDrive = 0;
  try {
    for (let i = 0; i < 8; i++) {
      position.z = i * 0.0018;
      const still = read(0);
      const moving = read(6);
      const capped = read(8.32);
      const fast = read(17.33);
      for (let j = 0; j < still.length; j++) {
        drive += Math.abs(capped[j] - still[j]);
        fastDrive += Math.abs(fast[j] - still[j]);
        if (Math.abs(still[j] - moving[j]) > 1) changed++;
        if (still[j] > 200 && Math.min(moving[j], capped[j], fast[j]) < 190) lostCore++;
        peak = Math.max(peak, moving[j]);
      }
    }
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced ? drive || fastDrive : !drive || fastDrive <= drive || fastDrive > drive * 2)
      throw new Error(JSON.stringify({ drive, fastDrive }));
    if (tableFraction < 0.30 || tableFraction > 0.33 || lostCore || peak < 180 ||
      (reduced ? changed !== 0 : changed < 1 || changed > 80)) {
      throw new Error(JSON.stringify({ tableFraction, changed, lostCore, peak }));
    }
    return { tableFraction, changed, lostCore, peak, drive, fastDrive, canvas: renderer.domElement };
  } finally {
    fx.dispose!();
    for (const m of [ball, table]) { m.geometry.dispose(); m.material.dispose(); }
    renderer.dispose();
  }
}
