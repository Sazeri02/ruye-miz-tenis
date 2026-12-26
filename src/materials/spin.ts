import { compactStampGLSL } from './ball';
import { shellLighting } from './shell';
import { Quaternion, Vector3, type MeshStandardMaterial } from 'three';
import { DT, type Snapshot } from '../contracts';

/** Accumulate inverse orientation for sampling the printed surface. The studio
 * input hook supplies every pre-step snapshot even on slow presentation frames.
 * No input, scene transform or simulation state is written. */
export function createBallPrint() {
  const inverse = new Quaternion();
  const turn = new Quaternion();
  const axis = new Vector3();
  const sweep = new Vector3();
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
    // A short virtual sports shutter. Constrain the angular approximation to
    // less than a third of a radian either side of the sample centre.
    sweep.copy(axis).applyQuaternion(inverse).multiplyScalar(1 / 1500).clampLength(0, 0.64);
  }

  // Rotate the lookup direction only. The UV seam travels with the ink and
  // the underlying sphere still casts the exact same shadow at every angle.
  function bind(material: MeshStandardMaterial) {
    material.customProgramCacheKey = () => material.map ? 'studio.ball.print.v8' : 'studio.ball.compact.v2';
    material.onBeforeCompile = shader => {
      shader.uniforms.studioSweep = { value: sweep };
      shader.uniforms.studioInverse = { value: inverse };
      shader.vertexShader = 'uniform vec4 studioInverse;\nvarying vec3 printDir;\n' + shader.vertexShader
        .replace('#include <begin_vertex>', /* glsl */ `
          #include <begin_vertex>
          vec3 q = studioInverse.xyz;
          printDir = normal + 2.0 * cross(q, cross(q, normal) + studioInverse.w * normal);
        `);
      const stamp = material.map ? '' : compactStampGLSL();
      shader.fragmentShader = stamp + 'uniform vec3 studioSweep;\nvarying vec3 printDir;\n' + shader.fragmentShader
        .replace('#include <lights_physical_pars_fragment>', shellLighting())
        .replace('#include <map_fragment>', /* glsl */ `
          vec3 d = normalize(printDir);
          #ifdef USE_MAP
            float u = atan(d.z, -d.x) / (2.0 * PI);
            vec2 printedUV = vec2(u, 0.5 + asin(clamp(d.y, -1.0, 1.0)) / PI);
            vec2 dx = dFdx(printedUV), dy = dFdy(printedUV);
            dx.x -= floor(dx.x + 0.5);
            dy.x -= floor(dy.x + 0.5);
            vec4 ink = textureGrad(map, printedUV, dx, dy);
            #ifdef USE_BUMPMAP
              const int radius = 4;
            #else
              const int radius = 2;
            #endif
            const float taps = float(2 * radius + 1);
            {
              // In the macro shot the stamp can cross dozens of pixels within
              // one exposure. Integrate its travel in linear light. Avoid the
              // extra taps for distant balls or away from the printed cap.
              vec3 travel = cross(studioSweep, d);
              float footprint = max(length(dFdx(d)), length(dFdy(d)));
              float span = length(travel) / max(footprint, 1e-6);
              // Fade from baked coverage to a signed contour only when the
              // print is enlarged and moving less than a few pixels.
              if (d.z > 0.90 && footprint < 0.012 && span < 3.0) {
                #ifdef USE_BUMPMAP
                  float edge = (ink.a - 0.5) * 0.06;
                #else
                  vec2 cap = clamp(d.xy / 0.60 + 0.5, vec2(0.01), vec2(0.99));
                  float edge = (textureLod(map, cap * vec2(0.25, 0.5), 0.0).a - 0.5) * 0.06;
                #endif
                float width = max(footprint, 0.001);
                float fill = saturate(0.5 - edge / width);
                vec3 sharp = mix(vec3(0.974), vec3(0.033, 0.042, 0.053), fill);
                float weight = (1.0 - smoothstep(0.016, 0.029, edge)) *
                               (1.0 - smoothstep(0.006, 0.012, footprint)) *
                               (1.0 - smoothstep(1.0, 3.0, span));
                ink.rgb = mix(ink.rgb, sharp, weight);
              }
              if (d.z > 0.74 && span > 1.0) {
                float r2 = dot(d.xz, d.xz);
                vec2 sweep = vec2((d.z * travel.x - d.x * travel.z) / (2.0 * PI * r2),
                                  travel.y / (PI * sqrt(r2)));
                vec2 stepUV = sweep / taps;
                // On a 2:1 equirectangular map measure the blur footprint in
                // texels. Let hardware integrate between adjacent taps along
                // the sweep while retaining detail across it.
                vec2 aspect = vec2(2.0, 1.0);
                vec2 along = stepUV * aspect;
                float pitch = max(length(dx * aspect), length(dy * aspect));
                vec2 across = normalize(vec2(-along.y, along.x));
                vec2 tapX = length(along) > pitch ? stepUV : dx;
                vec2 tapY = length(along) > pitch ? across * pitch / aspect : dy;
                float resolution = max(length(travel) / taps, footprint);
                float resolved = 1.0 - smoothstep(0.009, 0.019, resolution);
                vec4 sum = vec4(0.0);
                for (int i = -radius; i <= radius; i++) {
                  vec2 sampleUV = printedUV + stepUV * float(i);
                  vec4 sampleInk = textureGrad(map, sampleUV, tapX, tapY);
                  // At moderate speeds the sweep per tap can still fit
                  // inside one stroke. Resolve the contour only there.
                  if (resolved > 0.0 && d.z > 0.88) {
                    #ifdef USE_BUMPMAP
                      float edge = (sampleInk.a - 0.5) * 0.06;
                    #else
                      // Medium stores the magnified cap in spare alpha.
                      vec2 sampleXY = d.xy + travel.xy * (float(i) / taps);
                      vec2 cap = clamp(sampleXY / 0.60 + 0.5, vec2(0.01), vec2(0.99));
                      float edge = (textureLod(map, cap * vec2(0.25, 0.5), 0.0).a - 0.5) * 0.06;
                    #endif
                    float fill = saturate(0.5 - edge / max(resolution, 0.001));
                    vec3 sharp = mix(vec3(0.974), vec3(0.033, 0.042, 0.053), fill);
                    float weight = (1.0 - smoothstep(0.016, 0.029, edge)) * resolved;
                    sampleInk.rgb = mix(sampleInk.rgb, sharp, weight);
                  }
                  sum += sampleInk;
                }
                float weight = smoothstep(1.0, 3.0, span) * smoothstep(0.74, 0.81, d.z);
                ink = mix(ink, sum / taps, weight);
              }
            }
            diffuseColor.rgb *= ink.rgb;
          #else
            // At broadcast distance the lettering is subpixel.
            // Skip its arithmetic there and on the back of the sphere.
            float pitch = max(length(dFdx(d)), length(dFdy(d)));
            if (d.z > 0.75 && pitch < 0.1) {
              vec2 path = cross(studioSweep, d).xy;
              // Bound the gap between sample centres to roughly one stroke.
              // Only enlarged, fast-rotating caps need the extra samples.
              // Use one count for the entire ball. Picking per fragment
              // creates false contours when a stroke crosses a boundary.
              float sweepAngle = length(studioSweep);
              float count = sweepAngle < 0.003 ? 1.0 : clamp(ceil(sweepAngle / 0.026), 5.0, 25.0);
              vec2 delta = path / count;
              float width = max(max(0.001, pitch), length(delta) * 1.1);
              float coverage = 0.0;
              for (int i = 0; i < 25; ++i) {
                if (float(i) >= count) break;
                vec2 samplePos = d.xy + delta * (float(i) + 0.5 - count * 0.5);
                coverage += compactStamp(samplePos, width);
              }
              float fade = 1.0 - smoothstep(0.04, 0.1, pitch);
              diffuseColor.rgb *= mix(vec3(1.0), vec3(0.034, 0.043, 0.054), fade * coverage / count);
            }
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
