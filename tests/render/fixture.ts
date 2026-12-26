import { PerspectiveCamera, Scene, WebGLRenderer } from 'three';
import { createModule, type RenderTier } from '../../src/render';
import { makeCourt } from './court';

const root = document.querySelector('main')!;
const canvas = document.querySelector('canvas')!;
const scene = new Scene();
const camera = new PerspectiveCamera(30, 1, .04, 60);
camera.position.set(1.53, 2.1, 4.41);
camera.lookAt(0, .67, 0);
const renderer = new WebGLRenderer({ canvas, antialias: true });
const { ball } = makeCourt(scene);
const query = new URLSearchParams(location.search);
const tier = (['low', 'medium', 'high'] as RenderTier[]).find(t => t === query.get('tier')) ?? 'high';
const stack = createModule({ root, canvas, camera, renderer, scene }, { tier });
function draw() {
  camera.fov = 2 * Math.atan(.268 * Math.max(1, 1.12 * innerHeight / innerWidth)) * 180 / Math.PI;
  camera.updateProjectionMatrix();
  stack.resize(innerWidth, innerHeight, devicePixelRatio);
  stack.present();
  const p = ball.position.clone().project(camera);
  canvas.dataset.report = JSON.stringify({
    ...stack.stats(), ballX: (1 + p.x) * innerWidth / 2, ballY: (1 - p.y) * innerHeight / 2,
    error: renderer.getContext().getError(),
  });
}
window.addEventListener('resize', draw);
draw();
