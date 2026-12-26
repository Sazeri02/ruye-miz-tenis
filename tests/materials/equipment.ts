import {
  BoxGeometry, CylinderGeometry, Group, Mesh, PerspectiveCamera, Scene, SphereGeometry,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { MaterialLibrary } from '../../src/materials';
import { TABLE } from '../../src/contracts';

/** A small physical-scale fixture. Components have unit UV islands. */
export function equipment(scene: Scene, camera: PerspectiveCamera, lib: MaterialLibrary, view: string, spin: number) {
  const paddle = new Group();
  const blade = new CylinderGeometry(0.076, 0.076, 0.006, 96);
  const sheet = new CylinderGeometry(0.0755, 0.0755, 0.0035, 96);
  const top = new Mesh(sheet, lib.get('rubber'));
  const back = new Mesh(sheet, lib.get('rubber', 0x211f20));
  top.position.y = 0.00475;
  back.position.y = -top.position.y;
  const grip = new RoundedBoxGeometry(0.032, 0.023, 0.109, 6, 0.007);
  // Sweep U around the grip. V follows the handle axis on both top and sides.
  const { position, uv } = grip.attributes;
  for (let i = 0; i < position.count; i++) {
    const angle = Math.atan2(position.getY(i), position.getX(i));
    uv.setXY(i, 2 * (angle / (2 * Math.PI) + 0.5), 0.5 + position.getZ(i) / 0.109);
  }
  const handle = new Mesh(grip, lib.get('wood'));
  handle.position.z = 0.119;
  paddle.add(new Mesh(blade, lib.get('wood')), top, back, handle);
  const veneer = new CylinderGeometry(0.0761, 0.0761, 0.00049, 96);
  for (const offset of [-0.00185, 0.00185]) {
    const ply = new Mesh(veneer, lib.get('wood', 0x956043));
    ply.position.y = offset;
    paddle.add(ply);
  }
  paddle.rotation.y = -1.23;
  paddle.position.set(0.046, 0.0115, -0.012);
  const ball = new Mesh(new SphereGeometry(TABLE.ballRadius, 80, 40), lib.get('ball'));
  ball.position.set(0.13, TABLE.ballRadius, 0.052);
  const table = new Mesh(new BoxGeometry(TABLE.width, 0.025, TABLE.length), lib.get('table'));
  table.position.y = -0.0125;
  table.receiveShadow = true;
  ball.castShadow = true;
  paddle.traverse(child => { child.castShadow = true; child.receiveShadow = true; });
  scene.add(table, paddle, ball);
  camera.near = 0.01;
  camera.position.set(-0.035, 0.37, 0.344);
  camera.lookAt(0, 0, 0);
  if (view === 'replay') {
    camera.position.copy(ball.position).addScalar(0.081);
    camera.lookAt(ball.position);
  } else if (view === 'play') {
    camera.position.set(0.4, 1.18, 3.6);
    camera.lookAt(0, 0, 0);
  }
  ball.lookAt(camera.position);
  ball.rotateY(spin);
  camera.updateProjectionMatrix();
}
