import {
  DirectionalLight, HemisphereLight, Mesh, MeshStandardMaterial, PerspectiveCamera, SphereGeometry, WebGLRenderer,
} from 'three';
import { TABLE } from '../../src/contracts';
import { fixture } from './fixture';

export function tracking() {
  const camera = new PerspectiveCamera(25, 1.5, 0.01, 50);
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setSize(480, 320);
  renderer.setClearColor(0x152433);
  const { scene, fx, render, position, velocity, state } = fixture(undefined, camera, renderer.domElement);
  const key = new DirectionalLight(0xfff8ef, 3.5);
  key.position.set(1, 3, 2);
  const ball = new Mesh(new SphereGeometry(TABLE.ballRadius, 48, 32),
    new MeshStandardMaterial({ color: 0xfffcf1 }));
  scene.add(key, new HemisphereLight(0xa2cbff, 0x443333, 1.5), ball);
  const gl = renderer.getContext();
  const row = new Uint8Array(480 * 4);
  const shots = ['hold', 'track', 'pan', 'lateral', 'cut', 'clip', 'resize', 'lens', 'slow', 'strike'] as const;
  const stats: Array<{ shot: string; draws: number; width: number }> = [];
  try {
    for (const shot of shots) {
      fx.reset();
      const ticks = shot === 'slow' ? 15 : 2;
      const offAxis = shot === 'resize' || shot === 'lens';
      velocity.x = shot === 'hold' || offAxis ? 0 : 6;
      for (let step = 0; step < 3; step++) {
        camera.aspect = shot === 'resize' && step === 1 ? 0.5 : 1.5;
        camera.fov = shot === 'lens' && step === 1 ? 42 : 25;
        camera.near = shot === 'clip' && step === 2 ? 0.12 : 0.01;
        camera.updateProjectionMatrix();
        position.x = offAxis ? 0.05 : (step - 2) * velocity.x * ticks / 240;
        ball.position.copy(position);
        camera.position.set(shot === 'track' || shot === 'slow' || shot === 'strike' ? position.x : 0, 1, 0.48);
        if (shot === 'cut' && step < 2) {
          camera.position.set(1.5, 1, 1.6);
          camera.lookAt(0, 1, 0);
        } else {
          camera.lookAt(shot === 'pan' ? position.x : camera.position.x, 1, 0);
        }
        if (shot === 'strike' && step === 1) {
          state.tick = ticks;
          fx.event!({ tick: ticks, side: 0, kind: 'paddle', speed: velocity.x, position }, state);
        }
        render(step * ticks);
        renderer.render(scene, camera);
      }
      gl.readPixels(0, 160, 480, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
      const width = row.filter((value, i) => i % 4 === 0 && value > 23).length;
      const draws = renderer.info.render.calls;
      stats.push({ shot, draws, width });
      const blur = (shot === 'lateral' || shot === 'cut' || shot === 'clip') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
      if ((shot === 'clip' && width !== stats.find(s => s.shot === 'lateral')?.width) || draws !== (blur ? 2 : 1) || width < 55 ||
        (blur ? width <= stats[0].width : width !== stats[0].width + Number(offAxis))) throw new Error(JSON.stringify(stats));
    }
    return stats;
  } finally {
    fx.dispose!();
    ball.geometry.dispose();
    ball.material.dispose();
    renderer.dispose();
  }
}
