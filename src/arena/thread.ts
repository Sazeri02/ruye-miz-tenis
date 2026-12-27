import {
  type Camera,
  CylinderGeometry,
  type InstancedMesh,
  MeshStandardMaterial,
  Vector2,
  Vector3,
  Vector4,
  type WebGLRenderer,
} from 'three'
import { HZ, TABLE, type StudioEvent } from '../contracts'
import { NET } from './net'

const { rows, columns, diameter, meshHalfWidth, meshBottom, meshHeight } = NET

// Visual response only. The native event supplies ball centre and speed, not
// force or cloth displacement. Use a bounded, damped response on the match
// clock. Repeated frames, pause, rollback and rest require no integration.
export function bindTension(mesh: InstancedMesh) {
  const { bend } = mesh.material as ReturnType<typeof netYarn>
  let start = -1,
    amplitude = 0
  return {
    event(e: StudioEvent) {
      if (e.kind !== 'net' || !e.position || !(Math.abs(e.position.x) < meshHalfWidth)) return
      const contact = Math.min(1, Math.max(0, (e.position.y - meshBottom) / meshHeight))
      const compliance = 4 * contact * (1 - contact)
      if (!(e.speed > 0 && compliance > 0)) return
      start = e.tick
      bend.x = e.position.x
      amplitude = (e.side === 0 ? -1 : 1) * Math.min(e.speed * 0.00085, 0.011) * compliance
    },
    frame(tick: number) {
      if (start < 0) return
      const age = (tick - start) / HZ
      if (age < 0 || age >= 0.4) {
        start = -1
        bend.set(0, 0)
      } else {
        bend.y = amplitude * Math.exp(-14 * age) * Math.sin(2 * Math.PI * 9 * age)
      }
    },
  }
}

// Keep one instanced draw. Only resolve the over-under path when a thread
// approaches a pixel in the active render target. The shared five-sided wire
// remains untouched for the distant mesh, suspension lines and microphone.
export function bindWeave(mesh: InstancedMesh, renderer: WebGLRenderer) {
  const straight = mesh.geometry
  const yarn = mesh.material as ReturnType<typeof netYarn>
  const viewport = new Vector4(),
    cameraPosition = new Vector3()
  let woven: CylinderGeometry | undefined
  return {
    select(camera: Camera) {
      renderer.getCurrentViewport(viewport)
      cameraPosition.setFromMatrixPosition(camera.matrixWorld)
      const dx = Math.max(0, Math.abs(cameraPosition.x) - meshHalfWidth)
      const dy = Math.max(
        0,
        Math.abs(cameraPosition.y - TABLE.height - TABLE.netHeight / 2) - TABLE.netHeight / 2,
      )
      const distance = Math.hypot(dx, dy, cameraPosition.z)
      // Compare in pixel-metres so even a camera on the plane is safe.
      const pixels = 0.5 * viewport.w * camera.projectionMatrix.elements[5] * diameter
      const resolve = pixels > 1.25 * distance
      // A transient deflection can still be visible after the weave fades.
      const moving = Math.abs(yarn.bend.y) > 0.0001 && pixels > 0.38 * distance
      yarn.depthWrite = resolve
      if (mesh.count && (resolve || moving)) {
        woven ??= new CylinderGeometry(0.5, 0.5, 1, 5, rows, true)
        mesh.geometry = woven
      } else {
        mesh.geometry = straight
      }
    },
    dispose() {
      mesh.geometry = straight
      woven?.dispose()
    },
  }
}

// At match distance spread subpixel yarn over a small screen footprint,
// conserving opacity. At replay distance use depth testing at the crossings.
export function netYarn() {
  const viewport = new Vector4()
  const bend = new Vector2()
  const material = new MeshStandardMaterial({
    roughness: 0.95,
    transparent: true,
    depthWrite: false,
  })
  material.name = 'arena/net-yarn'
  material.onBeforeRender = (renderer) => {
    renderer.getCurrentViewport(viewport)
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.yarnViewport = { value: viewport }
    shader.uniforms.netBend = { value: bend }
    const varying = 'varying float threadWeight;\nvarying vec2 yarnMM;\n'
    shader.vertexShader =
      `
      uniform vec4 yarnViewport;
      uniform vec2 netBend;
      float pull(float u) {
        float x = (2.0*u - 1.0) * ${meshHalfWidth};
        float r = (x - netBend.x) * 5.5;
        return exp2(-r*r) * smoothstep(0.0, 0.12, min(u, 1.0-u));
      }
      ` +
      varying +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec4 yarnCentre = modelViewMatrix * instanceMatrix * vec4(0.0, position.y, 0.0, 1.0);
        float clipDepth = max(0.001, (projectionMatrix * yarnCentre).w);
        float diameter = length(instanceMatrix[0].xyz);
        float pixels = 0.5 * yarnViewport.w * projectionMatrix[1][1] * diameter / clipDepth;
        threadWeight = clamp(pixels / 1.5, 0.02, 1.0);
        transformed.xz /= threadWeight;
        yarnMM = vec2(1000.0 * length(instanceMatrix[1].xyz) * position.y, position.x);

        // Sample the same piecewise-linear curve on both strand directions,
        // so crossings stay together as the web moves. Pin all four hems.
        if (abs(position.y) < 0.499 && netBend.y != 0.0) {
          vec2 centre = instanceMatrix[3].xy + position.y * instanceMatrix[1].xy;
          float v = clamp((centre.y - ${meshBottom}) / ${meshHeight}, 0.0, 1.0);
          float cell = (centre.x / ${2 * meshHalfWidth} + 0.5) * ${rows}.0;
          float z = mix(pull(floor(cell) / ${rows}.0), pull(ceil(cell) / ${rows}.0), fract(cell));
          transformed.z += netBend.y * z * (4.0*v*(1.0-v)) / diameter;
        }
        // Each interior ring sits at a horizontal pick. Reverse the phase
        // on neighbouring warp strands, even when off-screen columns are culled.
        // Ends stay inside the folded hems. World Z is the radial Z of both.
        if (instanceMatrix[1].y > 0.01 && abs(position.y) < 0.499) {
          int row = int(round((position.y + 0.5) * ${rows}.0));
          int column = int(round(instanceMatrix[3].x * ${columns / (2 * meshHalfWidth)} + ${columns / 2}.0));
          float side = ((column + row) % 2 == 0) ? -1.0 : 1.0;
          transformed.z += side * 0.88 * smoothstep(1.25, 2.5, pixels);
        }
      `,
      )
    shader.fragmentShader =
      varying +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        diffuseColor.a *= threadWeight;
        // Spun plies only when their repeat is resolved. Keep the same
        // average at distance and avoid moire across the centre stripe.
        float twist = 5.9 * yarnMM.x + 4.5 * yarnMM.y;
        float detail = 1.0 - smoothstep(0.7, 2.7, fwidth(twist));
        diffuseColor.rgb *= 1.0 + detail * (0.14 * sin(twist) + 0.045 * cos(2.0*twist));
      `,
      )
  }
  return Object.assign(material, { bend })
}
