import {
  AmbientLight, BoxGeometry, DirectionalLight, Mesh, MeshBasicMaterial, PerspectiveCamera, SphereGeometry, WebGLRenderer,
} from 'three';
import { TABLE } from '../../src/contracts';
import { fixture } from './fixture';

// Invoke from Vite's app page with (await import('/tests/vfx/screen.ts')).screen().
export function screen(width = 960, height = 540) {
  const renderer = new WebGLRenderer({ preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  const camera = new PerspectiveCamera(25, width / height, 0.05, 10);
  const { scene, fx, render, velocity } = fixture(undefined, camera, renderer.domElement);
  fx.resize!(width, height, 1);
  camera.position.set(0, 1, 1);
  const ball = new Mesh(new SphereGeometry(TABLE.ballRadius, 64, 48), new MeshBasicMaterial());
  ball.position.y = 1;
  const blocker = new Mesh(new BoxGeometry(2, 2, 0.001), new MeshBasicMaterial({ color: 0x404040 }));
  blocker.position.set(0, 1, 0.0185);
  const fill = new AmbientLight(0xffffff, Math.PI);
  const key = new DirectionalLight(0xffffff, 0);
  key.position.set(1, 0, 0);
  scene.add(ball, blocker, fill, key);
  const gl = renderer.getContext();
  const row = new Uint8Array(width * 4);
  function sample(speed: number, blocked = false) {
    velocity.x = speed;
    blocker.visible = blocked;
    render(1);
    renderer.render(scene, camera);
    gl.readPixels(0, height >> 1, width, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
    const red = row.filter((_, i) => i % 4 === 0);
    return { red, width: red.filter(value => value > 1).length, calls: renderer.info.render.calls };
  }
  try {
    const still = sample(0);
    const moving = sample(20);
    velocity.z = 20;
    const axial = sample(0);
    velocity.z = 0;
    camera.position.z = 9;
    const distant = sample(3);
    const wide = sample(6);
    if (wide.calls !== (matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 2))
      throw new Error('Incorrect wide shot exposure');
    camera.position.z = 1;
    const blocked = sample(20, true);
    // At 6 m/s the full shutter is 7.5 mm. Its weighted half-sweep
    // samples the leading edge about 1.25 mm from centre. A plane
    // 7.5 mm towards the lens should hide that grazing surface.
    blocker.position.z = .007;
    const grazing = sample(6, true);
    const leak = grazing.red.filter((value, i) => still.red[i] === 0 && value !== 64).length;
    if (leak) throw Error(JSON.stringify({ width, leak }));
    camera.position.z = 0.45;
    const closeStill = sample(0);
    const closeMoving = sample(20);
    const padding = closeMoving.width - closeStill.width;
    camera.position.z = 1;
    fill.intensity = 0.05;
    key.intensity = Math.PI;
    const lit = sample(20);
    function edgePeak(start: number, end: number) {
      let peak = 0;
      for (let i = start; i < end; i++) {
        if (still.red[i] === 0) peak = Math.max(peak, lit.red[i]);
      }
      return peak;
    }
    const shadow = edgePeak(0, width >> 1);
    const highlight = edgePeak(width >> 1, width);
    render(240);
    fx.replay(0, 0.5);
    const dip = sample(0); // seek backwards into the replay
    const gain = moving.width / still.width;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (axial.calls !== 1 || axial.width !== still.width || distant.calls !== 1)
      throw new Error(JSON.stringify({ axial: axial.calls, distant: distant.calls }));
    if (!reduced && highlight < shadow + 12) throw new Error(JSON.stringify({ shadow, highlight }));
    if (still.width < 5 || still.calls !== 1 || moving.calls !== (reduced ? 1 : 2)
      || (reduced ? gain !== 1 || dip.width !== still.width : gain < 1.10 || gain > 1.23 || padding > height * 0.018 + 2 || padding < 4 || dip.width !== 0)
      || moving.red.some((value, i) => still.red[i] === 255 && value !== 255)
      || blocked.red.some((value, i) => still.red[i] === 0 && value !== 64) || gl.getError() !== gl.NO_ERROR) {
      throw new Error(JSON.stringify({ gain, calls: moving.calls, blocked: [...new Set(blocked.red.filter((_,i)=>still.red[i]===0))], dip: dip.width }));
    }
    return { reduced, wide: wide.calls, axial: axial.calls, distant: distant.calls, padding, shadow, highlight, still: still.width, moving: moving.width, calls: moving.calls, blocked: blocked.red[0], dip: dip.width };
  } finally {
    fx.dispose!();
    ball.geometry.dispose();
    ball.material.dispose();
    blocker.geometry.dispose();
    blocker.material.dispose();
    renderer.dispose();
  }
}
