import {
  BoxGeometry, BufferGeometry, LineBasicMaterial, LineSegments, Mesh, SphereGeometry,
  Vector3, type Material, type PerspectiveCamera, type Scene,
} from 'three';
import { TABLE } from '../../src/contracts';
import { courtFinish, type MaterialLibrary, type CourtPalette } from '../../src/materials';

export function court(scene: Scene, camera: PerspectiveCamera, library: MaterialLibrary, palette: CourtPalette) {
  const { table, floor, line, edge } = courtFinish(library, palette);
  const { width: w, length: l, height: h, netHeight: n } = TABLE;
  function box(material: Material, x: number, y: number, z: number, sx: number, sy: number, sz: number) {
    const part = new Mesh(new BoxGeometry(sx, sy, sz), material);
    part.position.set(x, y, z);
    part.castShadow = part.receiveShadow = true;
    scene.add(part);
  }
  box(floor, 0, -0.01, 0, 7, 0.02, 14);
  box(table, 0, h - 0.014, 0, w, 0.028, l);
  box(edge, 0, h - 0.034, 0, w, 0.012, l);
  box(line, 0, h + 0.0005, 0, 0.003, 0.001, l - 0.04);
  for (const sign of [-1, 1]) {
    box(line, sign * (w / 2 - 0.01), h + 0.0005, 0, 0.02, 0.001, l);
    box(line, 0, h + 0.0005, sign * (l / 2 - 0.01), w - 0.04, 0.001, 0.02);
    box(edge, sign * (w / 2 + 0.15), h + 0.07, 0, 0.024, 0.17, 0.024);
    for (const end of [-1, 1]) box(edge, sign * 0.52, 0.36, end * 0.98, 0.045, 0.72, 0.045);
  }
  const points: Vector3[] = [];
  const span = w + 0.3;
  for (let i = 0; i <= 152; i++) {
    const x = span * (i / 152 - 0.5);
    points.push(new Vector3(x, h, 0), new Vector3(x, h + n, 0));
  }
  for (let j = 0; j < 13; j++) {
    const y = h + n * j / 13;
    points.push(new Vector3(-span / 2, y, 0), new Vector3(span / 2, y, 0));
  }
  const thread = new LineBasicMaterial({ color: 0x17202b });
  const net = new LineSegments(new BufferGeometry().setFromPoints(points), thread);
  scene.add(net);
  box(line, 0, h + n - 0.006, 0, span, 0.012, 0.003);
  const ball = new Mesh(new SphereGeometry(TABLE.ballRadius, 40, 24), library.get('ball'));
  ball.position.set(0, h + 0.22, -0.63);
  ball.castShadow = true;
  scene.add(ball);
  camera.aspect = 16 / 9;
  camera.fov = 24;
  camera.position.set(11.02, 6.05, 0.21);
  camera.lookAt(0, 1.32, 0);
  camera.updateProjectionMatrix();
  return () => {
    net.geometry.dispose();
    thread.dispose();
  };
}
