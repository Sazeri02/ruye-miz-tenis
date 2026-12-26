import {
  BoxGeometry, Color, SpotLight, Fog, HemisphereLight, InstancedMesh,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Scene, SphereGeometry,
} from 'three';

// Photometric test chart in court form. Dimensions in metres. No game state.
export function makeCourt(scene: Scene) {
  scene.background = new Color(0x29334a);
  scene.fog = new Fog(0x29334a, 6, 19);
  const key = new SpotLight(0xfff8f0, 108, 14, .87, .58);
  key.position.set(-2, 5.4, -1.7);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(1024);
  Object.assign(key.shadow.camera, { near: 2, far: 11 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = .002;
  key.shadow.bias = -.0002;
  const rim = new SpotLight(0xadcfff, 75, 14, .8, .72);
  rim.position.set(2.3, 4, -3.3);
  scene.add(key, rim, new HemisphereLight(0xe0efff, 0xffdfd6, 1.65));

  const box = new BoxGeometry();
  function block(x: number, y: number, z: number, w: number, h: number, d: number,
    color: number, roughness = .65, metalness = 0, cast = true) {
    const mesh = new Mesh(box, new MeshStandardMaterial({ color, roughness, metalness }));
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.receiveShadow = true;
    mesh.castShadow = cast;
    scene.add(mesh);
    return mesh;
  }
  const floor = block(0, -.03, 0, 18, .06, 20, 0x622039, .37, 0, false);
  block(0, .746, 0, 1.525, .028, 2.74, 0x0d5775, .38);
  block(0, .692, 0, 1.52, .08, 2.73, 0x344054, .31, .4);
  block(0, .7602, 0, .003, .0003, 2.74, 0xf1f1ec, .46, 0, false);
  for (const side of [-1, 1]) {
    block(side * .7525, .7602, 0, .02, .0003, 2.74, 0xf1f1ec, .46, 0, false);
    block(0, .7602, side * 1.36, 1.485, .0003, .02, 0xf1f1ec, .46, 0, false);
    block(side * .915, .816, 0, .019, .213, .026, 0x1a2534, .3, .4);
    block(side * .821, .727, 0, .21, .026, .045, 0x25334a, .23, .36);
    for (const end of [-1, 1]) {
      block(side * .53, .343, end * .9, .065, .66, .083, 0x566781, .27, .57);
      block(side * .53, .018, end * .9, .093, .036, .103, 0x121625);
    }
    block(0, .22, side * .9, 1.03, .045, .054, 0x34495c, .32, .6);
    block(side * 3.6, .36, 0, .06, .72, 12, 0x253761);
  }
  block(0, .905, 0, 1.83, .015, .003, 0xe8e8df, .63, 0, false);
  const thread = new InstancedMesh(box, new MeshStandardMaterial({color: 0x0a1820}), 166);
  const m = new Matrix4();
  for (let i = 0; i < 153; ++i)
    thread.setMatrixAt(i, m.makeScale(.0011, .138, .0011).setPosition((i - 76) * .012, .829, 0));
  for (let i = 0; i < 13; ++i)
    thread.setMatrixAt(i + 153, m.makeScale(1.83, .0011, .0011).setPosition(0, .761 + i * .0113, 0));
  scene.add(thread);

  for (let i = -4; i <= 4; ++i) {
    block(i * 1.2, .36, -5.2, 1.19, .72, .1, 0x253761);
    block(i * 1.2, .7, -5.14, 1.18, .014, .01, 0x65b3dc);
    const strip = new Mesh(box, new MeshBasicMaterial({color: new Color(.45, 2.6, 4)}));
    strip.scale.set(1.12, .023, .015);
    strip.position.set(i * 1.2, 1.34, -6.95);
    scene.add(strip);
  }
  for (let row = 0; row < 5; ++row)
    block(0, .36 + row * .37, -7.5 - row * .83, 19, .74, .83, 0x293752, .7, 0, false);
  return { ball: makeBall(scene), key, floor };
}

export function makeBall(scene: Scene) {
  const ball = new Mesh(new SphereGeometry(.02, 32, 24), new MeshStandardMaterial({
    color: 0xfdf9ea, roughness: .48,
  }));
  ball.position.set(.32, 1.09, .435);
  ball.castShadow = true;
  scene.add(ball);
  return ball;
}
