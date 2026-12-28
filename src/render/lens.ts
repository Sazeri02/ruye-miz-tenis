import { Matrix4, Vector3, type PerspectiveCamera } from 'three';
import { HZ, TABLE, type Vec3 } from '../contracts';

/** The match lens uses the director's subject plane, never autofocus on a
 * flying ball. The exposure around the solid sphere belongs to VFX. */
export class BroadcastLens {
  private readonly ball = new Vector3();
  private readonly view = new Vector3();
  private readonly lastView = new Matrix4();
  private readonly lastProjection = new Matrix4();
  private lastShot?: string;
  private lastTick = -1;
  private tick = -1;
  private elapsed = 0;
  private aspect = 0;
  private width = 0;
  private height = 0;

  readonly guard = new Vector3();
  readonly priorClip = new Matrix4();
  shutter = 0;

  constructor(private readonly reducedMotion?: Pick<MediaQueryList, 'matches'>) {}

  reset() {
    this.lastShot = undefined;
    this.elapsed = this.shutter = 0;
  }

  frame(position: Vec3, tick: number, dt: number) {
    if (!(dt > 0) || tick < this.tick) this.reset();
    else this.elapsed += dt;
    this.tick = tick;
    this.ball.copy(position);
  }

  directed(camera: PerspectiveCamera) {
    return this.tick >= 0 && typeof camera.userData.broadcastShot === 'string' &&
      Number.isFinite(camera.focus) && camera.focus > camera.near;
  }

  prepare(camera: PerspectiveCamera, width: number, height: number, still = false) {
    camera.updateWorldMatrix(true, false);
    this.protectBall(camera, width, height);
    this.shutter = 0;
    // Use the time between presented poses. Several simulation callbacks
    // can run while one frame is in flight. Never accelerate a slow replay.
    const dt = Math.max(this.elapsed, (this.tick - this.lastTick) / HZ);
    const shot = still || this.reducedMotion?.matches ? undefined : camera.userData.broadcastShot;
    if (shot && this.lastShot === shot && dt > 0 && dt <= .1 &&
        camera.aspect === this.aspect && width === this.width && height === this.height &&
        this.continuousMove(camera, dt)) {
      this.priorClip.premultiply(this.lastProjection);
      this.shutter = Math.min(1, 1 / ((shot === 'contact' ? 800 : 320) * dt));
    }
    this.lastShot = shot;
    this.lastView.copy(camera.matrixWorldInverse);
    this.lastProjection.copy(camera.projectionMatrix);
    this.lastTick = this.tick;
    this.aspect = camera.aspect;
    this.width = width;
    this.height = height;
    this.elapsed = 0;
  }

  private continuousMove(camera: PerspectiveCamera, dt: number) {
    const from = this.lastProjection.elements, to = camera.projectionMatrix.elements;
    // Clipping-plane adjustments alone have no screen-space velocity.
    const sameLens = from[0] === to[0] && from[5] === to[5] && from[8] === to[8] && from[9] === to[9];
    if (sameLens && camera.matrixWorldInverse.equals(this.lastView)) return false;

    this.priorClip.multiplyMatrices(this.lastView, camera.matrixWorld);
    const e = this.priorClip.elements;
    // Reject a reframe even if the shot name is unchanged. A rigid rotation
    // has trace 1 + 2 cos(angle). Limit angular speed to 4 rad/s and dolly
    // to 10 m/s, then check zoom and principal-point jumps independently.
    return Math.hypot(e[12], e[13], e[14]) <= 10 * dt &&
      e[0] + e[5] + e[10] >= 1 + 2 * Math.cos(4 * dt) &&
      Math.abs(from[0] - to[0]) <= 3 * dt * Math.min(from[0], to[0]) &&
      Math.abs(from[5] - to[5]) <= 3 * dt * Math.min(from[5], to[5]) &&
      Math.abs(from[8] - to[8]) <= 3 * dt && Math.abs(from[9] - to[9]) <= 3 * dt;
  }

  private protectBall(camera: PerspectiveCamera, width: number, height: number) {
    const p = this.view.copy(this.ball).applyMatrix4(camera.matrixWorldInverse);
    const depth = -p.z;
    if (!(depth > camera.near && depth < camera.far)) {
      this.guard.set(-10, -10, 0);
      return;
    }
    // VFX caps travel at 26 mm and 1.8% of image height. Bound the
    // half-sweep and sphere separately, allowing for off-axis perspective.
    const e = camera.projectionMatrix.elements;
    const focal = .5 * Math.max(width * e[0], height * e[5]);
    const scale = focal * Math.hypot(1, p.x / depth, p.y / depth);
    const near = Math.max(.001, depth - TABLE.ballRadius - .013);
    const pixels = (TABLE.ballRadius * scale + Math.min(.013 * scale, .009 * height * depth)) / near;
    p.applyMatrix4(camera.projectionMatrix);
    this.guard.set((p.x + 1) * width * .5, (p.y + 1) * height * .5, pixels + 2);
  }
}

// The 28 mm entrance pupil and pixel limits are virtual lens settings.
// The reference ledger supplies framing and scale only.
export const lensPass = /* glsl */ `
  #ifdef USE_CONTACT_DEPTH
  uniform float focusDistance;
  uniform float shutter;
  uniform mat4 priorClip;
  uniform vec3 ballGuard;
  // Gather individual resolved texels. A bilinear sample straddling an
  // athlete can contain foreground light even when its nearest depth is far.
  vec4 lensTap(sampler2D source, ivec2 q, ivec2 size, float depth, vec3 centre) {
    q = clamp(q, ivec2(0), size - 1);
    // Inverse perspective w is reciprocal view depth, also for a shifted lens.
    float z = texelFetch(surfaceDepth, q, 0).r * 2. - 1.;
    float stepZ = depth * (inverseLens[2].w * z + inverseLens[3].w) - 1.;
    float weight = 1. - smoothstep(.025, .06, abs(stepZ));
    vec3 light = texelFetch(source, q, 0).rgb;
    return vec4(validLight(light) ? (light - centre) * weight : vec3(0.), max(0., stepZ));
  }

  vec4 lensPair(sampler2D source, ivec2 delta, ivec2 size, float depth, vec3 centre) {
    ivec2 q = ivec2(gl_FragCoord.xy);
    return .5 * (lensTap(source, q - delta, size, depth, centre)
               + lensTap(source, q + delta, size, depth, centre));
  }

  vec3 lensLight(sampler2D source, vec2 uv, vec3 centre) {
    if (focusDistance <= 0.) return centre;
    float guard = smoothstep(0., max(2., .3 * ballGuard.z), distance(gl_FragCoord.xy, ballGuard.xy) - ballGuard.z);
    if (guard == 0.) return centre;
    ivec2 size = textureSize(source, 0);
    vec3 p = pointAt(ivec2(gl_FragCoord.xy), size);
    float radius = .014 * focalLengthPx * abs(1. / focusDistance - 1. / -p.z);
    // Reproject the current surface without sampling any previous colour.
    // A box shutter has variance span²/12.
    vec2 sweep = vec2(0.);
    if (shutter > 0.) {
      vec4 prior = priorClip * vec4(p, 1.);
      if (prior.w > 0.)
        sweep = (2. * uv - 1. - prior.xy / prior.w) * vec2(size) * (.5 * shutter);
      sweep *= min(1., 2.4 / max(length(sweep), 1.));
    }
    // A uniform disc contributes r²/4 per axis. Fit the combined
    // covariance to a 3×3 kernel. Bound the diagonal mass so all weights
    // stay nonnegative, including on fast oblique pans.
    vec2 variance = min(vec2(.60), .25 * radius * radius + sweep * sweep / 12.);
    float strength = smoothstep(.003, .016, max(variance.x, variance.y));
    if (strength == 0.) return centre;
    float minor = min(variance.x, variance.y);
    float crossTerm = clamp(sweep.x * sweep.y / 12., -minor, minor);
    float diagonal = max(variance.x * variance.y, abs(crossTerm));
    vec4 h = lensPair(source, ivec2(1, 0), size, -p.z, centre);
    vec4 v = lensPair(source, ivec2(0, 1), size, -p.z, centre);
    vec4 rising = lensPair(source, ivec2(1, 1), size, -p.z, centre);
    vec4 falling = lensPair(source, ivec2(1,-1), size, -p.z, centre);
    vec3 change = (variance.x - diagonal) * h.rgb + (variance.y - diagonal) * v.rgb
                + .5 * (diagonal + crossTerm) * rising.rgb
                + .5 * (diagonal - crossTerm) * falling.rgb;
    // An MSAA resolve can mix foreground colour into a background
    // texel. Taper the gather one pixel behind a steep silhouette.
    float nearer = max(max(h.a, v.a), max(rising.a, falling.a));
    return centre + guard * strength * (1. - smoothstep(.07, .16, nearer)) * change;
  }
  #else
  vec3 lensLight(sampler2D source, vec2 uv, vec3 centre) { return centre; }
  #endif
`;
