import {
  Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Scene, WebGLRenderer, type Object3D,
} from 'three';
import { fixture } from './fixture';

interface CharacterPeer {
  createAthlete(side: 0 | 1): { root: Object3D; dispose(): void };
}

// Optional integration probe. Run on checkouts with the character department.
export function portrait() {
  const peer = Object.values(import.meta.glob<CharacterPeer>('../../src/characters/index.ts', { eager: true }))[0];
  if (!peer?.createAthlete) return 'character rig unavailable';
  const actor = peer.createAthlete(1);
  const scene = new Scene();
  const camera = new PerspectiveCamera(20, 1.6, 0.01, 30);
  const renderer = new WebGLRenderer({ antialias: true });
  renderer.setSize(640, 400);
  scene.background = new Color(0x172330);
  const key = new DirectionalLight(0xfff1de, 3.1);
  key.position.set(2, 4, 1);
  scene.add(actor.root, key, new HemisphereLight(0xaabfe5, 0x332416, 1.55));
  const { fx, state, position, render } = fixture(scene, camera, renderer.domElement);
  state.phase = 'point';
  const gl = renderer.getContext();
  const pixels = new Uint8Array(640 * 400 * 4);
  function draw(tick: number) {
    render(tick);
    renderer.render(scene, camera);
    gl.readPixels(0, 0, 640, 400, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    return renderer.info.render.calls;
  }
  try {
    return ['front', 'angle', 'rear'].map(view => {
      if (view === 'angle') camera.position.set(0.36, 1.665, 0.42);
      else camera.position.set(0, 1.665, view === 'rear' ? -0.55 : 0.55);
      camera.lookAt(0, 1.665, 0.065);
      fx.reset();
      const base = draw(0);
      const dry = pixels.slice();
      for (let n = 1; n <= 12; n++) {
        fx.event!({ kind: 'paddle', side: 1, position, speed: 16, tick: n * 240 }, state);
      }
      const draws = draw(3000) - base;
      let dim = 0, bright = 0, peak = 0;
      for (let i = 1; i < pixels.length; i += 4) {
        const diff = pixels[i] - dry[i];
        if (diff < -3) dim++;
        if (diff > 3) bright++;
        peak = Math.max(peak, diff);
      }
      const result = { view, draws, dim, bright, peak };
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (dim || (reduced || view === 'rear' ? draws || peak : !bright || draws !== 2)) throw new Error(JSON.stringify(result));
      return result;
    });
  } finally {
    fx.dispose!();
    actor.dispose();
    renderer.dispose();
  }
}
