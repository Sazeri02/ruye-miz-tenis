import { bladeClipper } from './blade';
import { clipShutter } from './shutter';
import { createCameraMotion } from './camera';
import { DT, TABLE, type BallState, type Snapshot } from '../contracts';
import { type PerspectiveCamera, FloatType, HalfFloatType, MathUtils, Mesh, ShaderMaterial, SphereGeometry, UniformsLib, UniformsUtils, Vector2, Vector3 } from 'three';

export type Motion = Pick<BallState, 'position' | 'velocity'>;

const radius = TABLE.ballRadius;
const shutterSeconds = 1 / 800;
const maxTravel = 0.026;

// A conservative ellipsoid bounds the entire shutter interval. In view space,
// intersect the projected segment with a radius-r disc perpendicular to the
// eye ray. Its clipped length is the fraction of time this ray saw the ball.
// The opaque, separately lit ball remains sharp and owns its silhouette.
export function createExposure() {
  const motion = createCameraMotion();
  const clipBlades = bladeClipper();
  const displacement = new Vector3();
  const shutterSlope = { value: 1 };
  const linearTarget = { value: false };
  const response = { value: 1 };
  const resampled = { value: 0 };
  const interval = new Vector2(-0.5, 0.5);
  const centre = new Vector3();
  const direction = new Vector3();
  const mesh = new Mesh(new SphereGeometry(1, 20, 12), new ShaderMaterial({
    lights: true,
    uniforms: {
      ...UniformsUtils.clone(UniformsLib.lights), linearTarget, response, resampled, shutterSlope,
      shutter: { value: interval }, travel: { value: displacement }, radius: { value: radius },
    },
    transparent: true, depthWrite: false, depthTest: true,
    vertexShader: /* glsl */ `
      uniform vec3 travel;
      uniform float radius;
      varying vec3 viewRay, centre, movement;
      void main() {
        centre = modelViewMatrix[3].xyz;
        movement = mat3(viewMatrix) * travel;
        // Limit the projected shutter to 1.8% of frame height even in a
        // telephoto insert. Derivative of perspective division at the centre
        // accounts for off-axis travel towards or away from the lens.
        float depth = max(0.001, -centre.z);
        vec2 transverse = movement.xy + centre.xy * (movement.z / depth);
        float projected = length(transverse) * projectionMatrix[1][1] * 0.5 / depth;
        movement *= min(1., 0.018 / max(0.00001, projected));
        vec3 axis = normalize(movement);
        // Give distant subpixel taps room outside the shell. The bounding
        // mesh is only a rasterisation proxy, not the physical silhouette.
        float diameter = radius * projectionMatrix[1][1] / depth;
        float pad = mix(1.4, 1.16, smoothstep(.011, .035, diameter));
        vec3 offset = position * (radius * pad);
        offset += axis * dot(position, axis) * length(movement) * 0.65;
        viewRay = centre + offset;
        gl_Position = projectionMatrix * vec4(viewRay, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      #include <common>
      #include <lights_pars_begin>
      uniform mat4 projectionMatrix;
      // Approximate the ball's matte outer shell at the same shutter sample
      // used for depth. Three supplies light vectors in camera space.
      vec3 shellLight(vec3 point, vec3 n) {
        vec3 irradiance = ambientLightColor;
        IncidentLight lamp;
        #if NUM_HEMI_LIGHTS > 0
          for (int i = 0; i < NUM_HEMI_LIGHTS; i++)
            irradiance += getHemisphereLightIrradiance(hemisphereLights[i], n);
        #endif
        #if NUM_DIR_LIGHTS > 0
          for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
            getDirectionalLightInfo(directionalLights[i], lamp);
            irradiance += lamp.color * max(0., dot(n, lamp.direction));
          }
        #endif
        #if NUM_POINT_LIGHTS > 0
          for (int i = 0; i < NUM_POINT_LIGHTS; i++) {
            getPointLightInfo(pointLights[i], point, lamp);
            irradiance += lamp.color * max(0., dot(n, lamp.direction));
          }
        #endif
        #if NUM_SPOT_LIGHTS > 0
          for (int i = 0; i < NUM_SPOT_LIGHTS; i++) {
            getSpotLightInfo(spotLights[i], point, lamp);
            irradiance += lamp.color * max(0., dot(n, lamp.direction));
          }
        #endif
        return vec3(0.86, 0.84, 0.79) * irradiance * RECIPROCAL_PI;
      }
      uniform float radius, response, resampled, shutterSlope;
      uniform bool linearTarget;
      uniform vec2 shutter;
      varying vec3 viewRay, centre, movement;
      // Return coverage and the first time moment for one eye ray.
      vec2 shutterAt(vec3 delta, vec3 axis, float span) {
        float r2 = dot(delta, delta);
        if (r2 < radius * radius) return vec2(0.);
        float closest = -dot(delta, axis);
        float halfChord = sqrt(max(radius * radius - r2 + closest * closest, 0.));
        float start = max(shutter.x * span, closest - halfChord);
        float end = min(shutter.y * span, closest + halfChord);
        if (end <= start) return vec2(0.);
        // Outside the opaque sphere an interval lies on one side of zero.
        // Integrate 1 - 2k|t| on that interval.
        float mid = (start + end) * 0.5 / span;
        float width = (end - start) / span;
        float mean = 1. - 2. * shutterSlope * abs(mid);
        // The triangular response shifts the sample used for lighting
        // and depth towards now. Integrate t * weight(t) analytically.
        float moment = mid * mean - sign(mid) * shutterSlope * width * width / 6.;
        return vec2(mean, moment) * width;
      }
      vec2 pairAt(vec3 delta, vec3 axis, float span, vec3 offset) {
        return shutterAt(delta + offset, axis, span) + shutterAt(delta - offset, axis, span);
      }
      void main() {
        vec3 ray = normalize(viewRay);
        vec3 delta = centre - ray * dot(centre, ray);
        vec3 sweep = movement - ray * dot(movement, ray);
        float span = length(sweep);
        vec3 dx = dFdx(delta);
        vec3 dy = dFdy(delta);
        if (span < 0.001 || dot(delta, delta) < radius * radius) discard;
        vec3 axis = sweep / span;
        // Analytic edges can be narrower than a pixel at broadcast distance.
        // Filter the footprint inside the same tiny mesh, with a single light
        // evaluation and no extra scene pass. Close inserts keep a sharp edge.
        float footprint = max(length(dx), length(dy));
        float filterWidth = smoothstep(0.0035, 0.0065, footprint);
        vec2 sampleSum = filterWidth < 1. ? shutterAt(delta, axis, span) : vec2(0.);
        if (filterWidth > 0.) {
          // Symmetric pairs cover eight distinct rows and columns per pixel.
          vec3 u = dx / 16., v = dy / 16.;
          vec2 taps = pairAt(delta, axis, span, u + 3. * v)
                    + pairAt(delta, axis, span, v - 3. * u)
                    + pairAt(delta, axis, span, 5. * u - 7. * v)
                    + pairAt(delta, axis, span, 5. * v + 7. * u);
          sampleSum = mix(sampleSum, taps * 0.125, filterWidth);
        }
        if (sampleSum.x <= 0.) discard;
        float t = sampleSum.y / sampleSum.x;
        // Normalise against the full shutter before surface clipping.
        // Occlusion and the contact release can only remove light.
        float coverage = sampleSum.x / (1. - 0.5 * shutterSlope);
        // Resolve actual front-surface depth instead of the bounding mesh.
        vec3 offset = delta + sweep * t;
        float front = dot(centre + movement * t, ray)
                    - sqrt(max(0., radius * radius - dot(offset, offset)));
        vec4 clip = projectionMatrix * vec4(ray * front, 1.);
        gl_FragDepth = 0.5 + 0.5 * clip.z / clip.w;
        vec3 n = normalize(ray * front - centre - movement * t);
        // Direct canvas blending happens after output encoding. An HDR pass
        // blends before the display curve, which lifts faint edges on a dark
        // court. Compress these small coverage weights in linear light.
        float alpha = 0.56 * coverage * response;
        if (linearTarget) {
          // With a resolved rim, the presenter already softens the fringe.
          float weight = sqrt(sqrt(alpha));
          // The optical footprint taps have already averaged small silhouettes.
          alpha *= mix(weight, 1., smoothstep(0.0035, 0.013, footprint));
          // Below four pixels the presenter distributes a broad sweep over
          // neighbouring samples. Preserve faint, nearly axial movement.
          float distant = smoothstep(0.010, 0.015, footprint);
          alpha *= 1. - 0.28 * distant * smoothstep(0.009, 0.018, span);
          // The upscaler restores peak contrast. Taper only the brighter
          // part of the fringe to avoid a flash as the drawing buffer shrinks.
          alpha *= 1. - 0.28 * resampled * smoothstep(0.008, 0.065, alpha);
        }
        gl_FragColor = vec4(shellLight(ray * front, n), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  mesh.name = 'vfx.ballExposure';
  // Read the bound target at draw time, including mid-match tier fallbacks.
  mesh.onBeforeRender = renderer => {
    const type = renderer.getRenderTarget()?.texture.type;
    linearTarget.value = type === HalfFloatType || type === FloatType;
    resampled.value = MathUtils.clamp((1 - renderer.getPixelRatio()) * 5, 0, 1);
  };
  mesh.visible = false;
  // The vertex shader expands geometry in view space, including on camera cuts.
  mesh.geometry.computeBoundingSphere();
  mesh.geometry.boundingSphere!.radius = 1.4 * radius + 0.65 * maxTravel;

  function reset() {
    motion.reset();
    clipBlades.reset();
  }

  function update(ball: Motion | undefined, playbackRate = 1, camera?: PerspectiveCamera, height = 0, time = 0,
                  players?: Snapshot['players'], preceding?: Snapshot['players'], release = 1) {
    mesh.visible = false;
    if (!ball || !(playbackRate > 0)) return reset();
    // Keep blade motion across a speed ramp or a subpixel frame where
    // the shutter mesh will be culled before fragment work is submitted.
    if (preceding) clipBlades.record(preceding, time - DT);
    clipBlades.record(players, time);
    const p = ball.position;
    const v = camera ? motion.sample(ball, camera, time) : ball.velocity;
    if (!(release > 0)) return;
    mesh.position.set(p.x, p.y, p.z);
    const duration = shutterSeconds * Math.min(1, playbackRate);
    displacement.set(v.x, v.y, v.z).multiplyScalar(duration);
    const distance = displacement.length();
    if (distance < 0.003 || !Number.isFinite(distance + mesh.position.lengthSq())) return;
    // A replay speed ramp can cross the shutter cutoff in a single tick.
    // Fade over 1.5 mm of travel instead of introducing a hard fringe.
    response.value = MathUtils.smoothstep(distance, 0.003, 0.0045);
    let requested = distance, screenLimit = 1;
    // Avoid submitting an invisible mesh for balls moving towards the lens
    // or covering less than a pixel during the exposure. No frame history,
    // so a cut or abrupt camera change cannot leave a trail.
    if (camera && height > 0) {
      centre.copy(mesh.position).applyMatrix4(camera.matrixWorldInverse);
      const depth = -centre.z;
      if (depth <= 0) return;
      // Preserve a readable exposure in the master shot where the ball
      // covers about 1% of frame height. Ease from 1/800 to 1/320 s only
      // for fast play. Slow shots, replays and inserts retain a tight shutter.
      const diameter = radius * camera.projectionMatrix.elements[5] / depth;
      const wide = 1 - MathUtils.smoothstep(diameter, 0.011, 0.035);
      const fast = MathUtils.smoothstep(distance / shutterSeconds, 3, 5);
      requested *= 1 + 1.5 * wide * fast;
      direction.copy(displacement).transformDirection(camera.matrixWorldInverse);
      const x = direction.x + centre.x * direction.z / depth;
      const y = direction.y + centre.y * direction.z / depth;
      // Axial velocity changes depth, but must not switch on a fringe when
      // the apparent lateral travel is unchanged. Include off-axis parallax.
      const transverse = Math.hypot(x, y);
      response.value = MathUtils.smoothstep(distance * transverse, 0.003, 0.0045);
      const span = transverse * Math.min(maxTravel, requested);
      const pixels = span * camera.projectionMatrix.elements[5] * height * 0.5 / depth;
      response.value *= MathUtils.smoothstep(pixels, 0.9, 1.35);
      screenLimit = Math.min(1, 0.018 * height / pixels);
    }
    if (response.value < 0.005) return;
    // Crop the original triangle to the fraction retained by both limits.
    // Squeezing its full width into the cap makes all faster shots alike.
    const travel = Math.min(maxTravel, requested);
    const retained = travel * screenLimit;
    shutterSlope.value = retained / requested;
    const seconds = duration * (retained / distance);
    clipShutter(interval, ball, seconds);
    clipBlades.clip(interval, ball, seconds, players);
    interval.x = Math.max(interval.x, -0.5 * release);
    displacement.multiplyScalar(travel / distance);
    mesh.visible = true;
  }

  return { mesh, update, reset, dispose() { mesh.geometry.dispose(); mesh.material.dispose(); } };
}
