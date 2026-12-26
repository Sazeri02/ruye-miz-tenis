import { Quaternion, Vector3, type MeshStandardMaterial } from 'three';
import { DT, type Snapshot } from '../contracts';

/** Accumulate inverse orientation for sampling the printed surface. The studio
 * input hook supplies every pre-step snapshot even on slow presentation frames.
 * No input, scene transform or simulation state is written. */
export function createBallPrint() {
  const inverse = new Quaternion();
  const turn = new Quaternion();
  const axis = new Vector3();
  let tick = -1;

  function sample(state: Snapshot) {
    if (tick < 0 || state.tick < tick || state.phase === 'ready') inverse.identity();
    else if (state.tick > tick) {
      const radians = axis.length() * (state.tick - tick) * DT;
      if (radians) {
        turn.setFromAxisAngle(axis.normalize(), -radians);
        inverse.multiply(turn).normalize();
      }
    }
    tick = state.tick;
    axis.copy(state.ball.spin);
  }

  // Rotate the lookup direction only. The UV seam travels with the ink and
  // the underlying sphere still casts the exact same shadow at every angle.
  function bind(material: MeshStandardMaterial) {
    material.customProgramCacheKey = () => 'studio.ball.print.v1';
    material.onBeforeCompile = shader => {
      shader.uniforms.studioInverse = { value: inverse };
      shader.vertexShader = 'uniform vec4 studioInverse;\nvarying vec3 printDir;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', /* glsl */ `
          #include <begin_vertex>
          vec3 q = studioInverse.xyz;
          printDir = normal + 2.0 * cross(q, cross(q, normal) + studioInverse.w * normal);
        `);
      shader.fragmentShader = 'varying vec3 printDir;\n' + shader.fragmentShader
        .replace('#include <map_fragment>', /* glsl */ `
          vec3 d = normalize(printDir);
          float u = atan(d.z, -d.x) / (2.0 * PI);
          vec2 printedUV = vec2(u, 0.5 + asin(clamp(d.y, -1.0, 1.0)) / PI);
          vec2 dx = dFdx(printedUV), dy = dFdy(printedUV);
          dx.x -= floor(dx.x + 0.5);
          dy.x -= floor(dy.x + 0.5);
          #ifdef USE_MAP
            diffuseColor *= textureGrad(map, printedUV, dx, dy);
          #endif
        `)
        .replace('#include <roughnessmap_fragment>', /* glsl */ `
          float roughnessFactor = roughness;
          #ifdef USE_ROUGHNESSMAP
            vec2 finish = textureGrad(roughnessMap, printedUV, dx, dy).rg;
            roughnessFactor *= finish.g;
          #endif
        `)
        .replace('#include <normal_fragment_maps>', /* glsl */ `
          #if defined(USE_BUMPMAP) && defined(USE_ROUGHNESSMAP)
            vec2 adjacent = vec2(textureGrad(bumpMap, printedUV + dx, dx, dy).r,
                                 textureGrad(bumpMap, printedUV + dy, dx, dy).r);
            normal = perturbNormalArb(-vViewPosition, normal, bumpScale * (adjacent - finish.r), faceDirection);
          #endif
        `);
    };
  }
  return { sample, inverse, bind };
}
