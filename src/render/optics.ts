import {
  BufferGeometry, ConstantAlphaFactor, CustomBlending, DepthTexture, Euler, Float32BufferAttribute, HalfFloatType, Matrix4, Mesh, NoBlending,
  OneMinusConstantAlphaFactor, OrthographicCamera,
  ShaderMaterial, Vector2, Vector3, WebGLRenderTarget,
  type PerspectiveCamera, type Scene, type WebGLRenderer,
} from 'three';
import { lensPass, type BroadcastLens } from './lens';
import { contactPass, liveSector, stillSectors } from './contacts';
import { targetBytes, type settings } from './settings';
import { scatterKernel } from './scatter';
import { StillSequence, type StillId } from './temporal';

// One triangle covers the viewport. Clip the extra extent in hardware and
// avoid running fragment quads twice across a shared diagonal.
function screenTriangle() {
  return new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
}

const vertexShader = /* glsl */ `
  void main() {
    gl_Position = vec4(position.xy, 0., 1.);
  }`;

const gather = /* glsl */ `
  uniform sampler2D source;
  uniform float exposure;
  vec3 highlights(vec3 light) {
    if (!all(greaterThanEqual(light, vec3(0.))) || !all(lessThanEqual(light, vec3(65504.)))) return vec3(0.);
    vec3 c = clamp(light, vec3(0.), vec3(12. / exposure));
    float peak = max(c.r, max(c.g, c.b)) * exposure;
    float low = min(c.r, min(c.g, c.b)) * exposure;
    // Include narrow luminous colour banks below the white shoulder.
    float band = smoothstep(.44, .63, peak - low) * smoothstep(.50, .69, peak);
    float glare = max(.84 * band, smoothstep(1.35, 3., peak));
    return c * glare;
  }
  void main() {
    ivec2 size = textureSize(source, 0);
    // Threshold each resolved texel first. Averaging before the threshold
    // causes thin light strips to switch off between sample centres.
    ivec2 start = ivec2(gl_FragCoord.xy) * 4;
    vec3 total = vec3(0.);
    for (int y = 0; y < 4; ++y)
      for (int x = 0; x < 4; ++x) {
        ivec2 q = start + ivec2(x, y);
        if (all(lessThan(q, size))) total += highlights(texelFetch(source, q, 0).rgb);
      }
    gl_FragColor = vec4(total * .0625, 1.);
  }`;

const diffuse = /* glsl */ `
  uniform sampler2D source;
  uniform vec2 stepUV;
  uniform vec2 taps[4];
  uniform float centre;
  void main() {
    vec2 vUv = gl_FragCoord.xy / vec2(textureSize(source, 0));
    vec3 c = centre * texture2D(source, vUv).rgb;
    for (int i = 0; i < 4; ++i) {
      vec2 tap = taps[i];
      if (tap.y == 0.) break;
      vec2 offset = tap.x * stepUV;
      c += tap.y * (texture2D(source, vUv + offset).rgb + texture2D(source, vUv - offset).rgb);
    }
    gl_FragColor = vec4(c, 1.);
  }`;

// The material path can extrapolate below zero at grazing angles. Passing
// negative linear light through a neutral tone curve can turn it bright white.
// Only damaged texels take the four-neighbour path. Keep scene HDR range.
const radiance = /* glsl */ `
  bool validLight(vec3 c) {
    return all(greaterThanEqual(c, vec3(0.))) && all(lessThanEqual(c, vec3(65504.)));
  }
  vec3 filteredTap(sampler2D source, vec2 uv, vec3 fallback) {
    vec3 c = texture2D(source, uv).rgb;
    // One negative texel can contaminate all four bilinear taps.
    return validLight(c) ? c : fallback;
  }
  vec4 radianceAt(sampler2D source) {
    // Live display, accumulation and history presentation have matching
    // source and destination extents. Even tiny interpolation errors at a
    // texel centre can borrow negative radiance from the adjacent material.
    ivec2 p = ivec2(gl_FragCoord.xy);
    vec4 c = texelFetch(source, p, 0);
    if (validLight(c.rgb)) return c;
    ivec2 size = textureSize(source, 0);
    // Avoid pulling the opposite side of a silhouette into the repair.
    // Compare opposing pairs in linear colour space. If neither axis is
    // complete, average only the valid neighbours.
    vec3 total = vec3(0.);
    float count = 0.;
    float best = 1e20;
    vec3 estimate = vec3(0.);
    vec3 unpaired = vec3(0.);
    vec3 pairA = vec3(0.);
    vec3 pairB = vec3(0.);
    const ivec2 axes[2] = ivec2[2](ivec2(1,0), ivec2(0,1));
    for (int i = 0; i < 2; i++) {
      vec3 a = texelFetch(source, clamp(p + axes[i], ivec2(0), size - 1), 0).rgb;
      vec3 b = texelFetch(source, clamp(p - axes[i], ivec2(0), size - 1), 0).rgb;
      bool first = validLight(a);
      bool second = validLight(b);
      if (first && second) {
        float gradient = dot(a - b, a - b);
        if (gradient < best) {
          best = gradient;
          pairA = a;
          pairB = b;
          estimate = .5 * (a + b);
        }
      } else if (first || second) {
        unpaired = first ? a : b;
      }
      if (first) { total += a; count += 1.; }
      if (second) { total += b; count += 1.; }
    }
    // At two adjacent failures the only intact axis may straddle
    // a material change. Recover from the most similar pair of three
    // without sampling outside this cross or combining unrelated hues.
    if (count == 3.) {
      vec3 da = unpaired - pairA;
      vec3 db = unpaired - pairB;
      float s = dot(da, da), t = dot(db, db);
      if (min(s, t) < best) estimate = .5 * (unpaired + (s < t ? pairA : pairB));
    }
    if (best < 1e20) return vec4(estimate, c.a);
    return vec4(total / max(count, 1.), c.a);
  }`;

const average = radiance + contactPass + lensPass + /* glsl */ `
  uniform sampler2D source;
  void main() {
    vec4 current = radianceAt(source);
    vec2 vUv = gl_FragCoord.xy / vec2(textureSize(source, 0));
    current.rgb = lensLight(source, vUv, current.rgb) * visibility();
    gl_FragColor = current;
  }`;

const finish = radiance + contactPass + lensPass + /* glsl */ `
  uniform sampler2D source;
  uniform sampler2D halo;
  uniform float amount;
  uniform float smoothing;
  uniform float resample;
  uniform vec2 stepUV;
  void main() {
    vec2 vUv = gl_FragCoord.xy / vec2(textureSize(source, 0));
    gl_FragColor = radianceAt(source);
    // Reconstruct from four half-texel taps of this frame only. A bright
    // ball cannot leave radiance in the next frame, even after a camera cut.
    if (smoothing > 0.) {
      vec2 b = vec2(stepUV.x, -stepUV.y);
      vec3 nw = filteredTap(source, vUv - stepUV, gl_FragColor.rgb);
      vec3 se = filteredTap(source, vUv + stepUV, gl_FragColor.rgb);
      vec3 ne = filteredTap(source, vUv + b, gl_FragColor.rgb);
      vec3 sw = filteredTap(source, vUv - b, gl_FragColor.rgb);
      // Prefer the diagonal that follows a silhouette. Equal gradients
      // give the ordinary tent, and the floor keeps flat patches stable.
      float nwContrast = length(nw - se);
      float neContrast = length(ne - sw);
      float along = (nwContrast + .005) / (nwContrast + neContrast + .01);
      vec3 mean = .5 * mix(nw + se, ne + sw, along);
      vec3 sampleLight = gl_FragColor.rgb;
      float white = min(sampleLight.r, min(sampleLight.g, sampleLight.b));
      float keep = max(smoothstep(.75, 1.4, white), resample);
      // Spend more of the filter weight when the taps agree on an
      // edge direction. Compact highlights and scaled frames keep detail.
      float directionality = abs(2. * along - 1.);
      float weight = smoothing * mix(mix(.5, .8, directionality), .17, keep);
      vec3 filtered = mix(gl_FragColor.rgb, mean, weight);
      if (resample > 0.) {
        // Browser enlargement adds another low-pass filter. Restore contrast
        // on narrow bright features, without dark undershoot or hue shifts.
        vec3 c = gl_FragColor.rgb;
        float peak = max(c.r, max(c.g, c.b));
        float detail = max(0., 1. - max(mean.r, max(mean.g, mean.b)) / max(peak, .01));
        float rise = smoothstep(.29, .82, white) * smoothstep(.08, .30, detail);
        vec3 compensated = c * (1. + min(detail * 1.3, .52));
        vec3 scaled = mix(mix(c, mean, weight * .28), compensated, rise);
        filtered = mix(filtered, scaled, resample);
      }
      gl_FragColor.rgb = filtered;
    }
    gl_FragColor.rgb = lensLight(source, vUv, gl_FragColor.rgb) * visibility();
    if (amount > 0.) {
      // A partial tile at the right or top edge still spans four source pixels.
      vec2 scale = vec2(textureSize(source, 0)) / (4. * vec2(textureSize(halo, 0)));
      gl_FragColor.rgb += amount * texture2D(halo, vUv * scale).rgb;
    }
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <dithering_fragment>
  }`;

function pass(fragmentShader: string, final = false) {
  return new ShaderMaterial({
    uniforms: {
      sector: { value: liveSector }, occlusion: { value: 0 }, surfaceDepth: { value: null }, inverseLens: { value: null }, focalLengthPx: { value: 1 },
      focusDistance: { value: 0 }, ballGuard: { value: new Vector3() },
      priorClip: { value: new Matrix4() }, shutter: { value: 0 },
      resample: { value: 0 }, smoothing: { value: 0 },
      source: { value: null }, stepUV: { value: new Vector2() },
      exposure: { value: 1 }, halo: { value: null }, amount: { value: 0 },
    },
    vertexShader, fragmentShader: final ? '#include <common>\n#include <dithering_pars_fragment>\n' + fragmentShader : fragmentShader,
    blending: NoBlending, depthWrite: false, depthTest: false,
    toneMapped: final, dithering: final,
  });
}

/** Catch only an explicit completeness failure. Shader and scene errors must surface. */
export class IncompleteTarget extends Error {
  constructor(readonly contactDepth: boolean) {
    super('Incomplete offscreen framebuffer');
  }
}

// All intermediate textures are scene-linear. Only the display pass applies the transfer function.
export class Optics {
  private readonly validated = new WeakMap<WebGLRenderTarget, { width: number; height: number }>();
  private readonly image: WebGLRenderTarget;
  private readonly a = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  private readonly b = this.a.clone();
  private readonly down = pass(gather);
  private readonly blur = pass(diffuse);
  private readonly display = pass(finish, true);
  private readonly screen = new Mesh(screenTriangle(), this.down);
  private readonly lens = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  // A cached halo depends on radiance and exposure. Its presentation strength
  // is applied later, so changing only that value needs no blur pass.
  private haloExposure?: number;
  glareRejected = false;
  private shortSide = 0;
  private shadowMode?: number;
  private shadowsHeld = false;
  private environment?: number;
  private environmentVersion?: number;
  private environmentIntensity?: number;
  private readonly environmentRotation = new Euler();
  private layers?: number;
  private readonly sequence = new StillSequence();
  private readonly blend = pass(average);
  private history?: WebGLRenderTarget;
  private historyLimit = Infinity;
  holdingWithoutHistory = false;

  get accumulated() { return this.history ? this.sequence.count : 0; }

  constructor(readonly samples: number, readonly depth: boolean) {
    // Do not link a depth sampler or the contact loop on the default path.
    if (depth) {
      this.display.defines.USE_CONTACT_DEPTH = 1;
      this.blend.defines.USE_CONTACT_DEPTH = 1;
    }
    this.image = new WebGLRenderTarget(1, 1, {
      type: HalfFloatType, samples, resolveDepthBuffer: depth,
      depthTexture: depth ? new DepthTexture(1, 1) : null,
    });
    this.screen.frustumCulled = false;
  }

  releaseGlare() {
    this.haloExposure = undefined;
    this.a.dispose();
    this.b.dispose();
    this.validated.delete(this.a);
    this.validated.delete(this.b);
    this.blur.uniforms.source!.value = null;
    this.display.uniforms.halo!.value = null;
  }

  releaseHistory() {
    this.sequence.reset();
    this.history?.dispose();
    this.history = undefined;
  }

  private bind(renderer: WebGLRenderer, target: WebGLRenderTarget | null) {
    renderer.setRenderTarget(target);
    if (!target) return;
    const previous = this.validated.get(target);
    if (previous?.width === target.width && previous.height === target.height) return;
    // This synchronous check runs only on allocation and reallocation.
    const gl = renderer.getContext();
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
      throw new IncompleteTarget(Boolean(target.depthTexture));
    if (target.depthTexture && target.samples > 0) {
      // Three binds the multisample draw attachment by default. Also check
      // the already allocated single-sample resolve destination before the
      // first blit. No raw GL binds or private renderer state are needed.
      const samples = target.samples;
      try {
        target.samples = 0;
        renderer.setRenderTarget(target);
        if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
          throw new IncompleteTarget(true);
      } finally {
        target.samples = samples;
        renderer.setRenderTarget(target);
      }
    }
    this.validated.set(target, { width: target.width, height: target.height });
  }

  private contacts(pass: ShaderMaterial, camera: PerspectiveCamera, strength: number) {
    if (!this.depth) return;
    pass.uniforms.occlusion!.value = strength;
    pass.uniforms.surfaceDepth!.value = this.image.depthTexture;
    pass.uniforms.inverseLens!.value = camera.projectionMatrixInverse;
    pass.uniforms.focalLengthPx!.value = camera.projectionMatrix.elements[5] * this.image.height * .5;
  }

  private capture(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, stillId: StillId | undefined, accumulate: boolean, occlusion: number) {
    const { width, height } = this.image;
    if (stillId === undefined) {
      this.holdingWithoutHistory = false;
      if (this.history || this.sequence.count) this.releaseHistory();
      this.haloExposure = undefined;
      this.bind(renderer, this.image);
      renderer.render(scene, camera);
      return this.image;
    }
    // A host can change lighting between frames while the simulation stays
    // paused. Compare resource IDs so a replaced venue texture can be freed.
    const mode = renderer.shadowMap.enabled ? renderer.shadowMap.type : -1;
    const env = scene.environment;
    // The frame budget controller releases autoUpdate after a paused
    // lighting edit. Rebuild once on release, never when it takes the hold.
    const released = this.shadowsHeld && renderer.shadowMap.autoUpdate;
    this.shadowsHeld = mode !== -1 && !renderer.shadowMap.autoUpdate;
    if (released || (mode !== -1 && renderer.shadowMap.needsUpdate) ||
        mode !== this.shadowMode || this.layers !== camera.layers.mask ||
        this.environment !== env?.id || this.environmentVersion !== env?.version ||
        this.environmentIntensity !== scene.environmentIntensity ||
        (env && !this.environmentRotation.equals(scene.environmentRotation))) {
      this.sequence.reset();
      this.shadowMode = mode;
      this.layers = camera.layers.mask;
      this.environment = env?.id;
      this.environmentVersion = env?.version;
      this.environmentIntensity = scene.environmentIntensity;
      this.environmentRotation.copy(scene.environmentRotation);
    }
    this.holdingWithoutHistory = accumulate && width * height >= this.historyLimit;
    if (accumulate && !this.holdingWithoutHistory &&
        (this.history?.width !== width || this.history.height !== height)) {
      this.history ??= this.a.clone();
      this.history.setSize(width, height);
      try {
        // Probe before jittering the lens or submitting the court. An
        // unsupported history texture must not discard a valid HDR scene.
        this.bind(renderer, this.history);
      } catch (error) {
        if (!(error instanceof IncompleteTarget)) throw error;
        renderer.setRenderTarget(null);
        this.historyLimit = width * height;
        this.holdingWithoutHistory = true;
      }
    }
    if (!accumulate || this.holdingWithoutHistory) {
      if (this.history) this.releaseHistory();
      this.sequence.sample(camera, stillId, width, height, () => {
        this.haloExposure = undefined;
        this.bind(renderer, this.image);
        renderer.render(scene, camera);
      }, false);
      return this.image;
    }
    this.sequence.sample(camera, stillId, width, height, () => {
      this.haloExposure = undefined;
      this.bind(renderer, this.image);
      // The still ID guarantees a fixed scene. Projection jitter changes
      // the camera view only, so reuse the first sample's light-space maps.
      const automatic = renderer.shadowMap.autoUpdate;
      if (this.sequence.count > 0) renderer.shadowMap.autoUpdate = false;
      try {
        renderer.render(scene, camera);
      } finally {
        renderer.shadowMap.autoUpdate = automatic;
      }
      // The resolved depth and inverse projection belong to this subpixel
      // sample. The final display has neither the same lens nor matching depth.
      this.contacts(this.blend, camera, occlusion);
      const count = this.sequence.count;
      this.blend.uniforms.sector!.value = stillSectors[count];
      // Accumulate in one RGBA16F target. Fixed-function blending reads
      // the attachment without a second history texture or a feedback loop.
      this.blend.blending = count ? CustomBlending : NoBlending;
      this.blend.blendSrc = ConstantAlphaFactor;
      this.blend.blendDst = OneMinusConstantAlphaFactor;
      this.blend.blendAlpha = 1 / (count + 1);
      this.draw(renderer, this.blend, this.image, this.history!);
    });
    return this.history!;
  }

  render(renderer: WebGLRenderer, scene: Scene, camera: PerspectiveCamera, profile: ReturnType<typeof settings>, stillId?: StillId, lens?: BroadcastLens) {
    const { glare, smoothing, targetBytes: budget, occlusion } = profile;
    const { width, height } = renderer.domElement;
    this.image.setSize(width, height);
    try {
      const fits = stillId !== undefined && targetBytes(width, height, this.samples, glare > 0 && !this.glareRejected, true) <= budget;
      // Resolve focus with each matching depth sample, before accumulating
      // the paused image. Never re-filter history with the last sample's depth.
      const focus = this.depth && lens ? camera.focus : 0;
      if (this.blend.uniforms.focusDistance!.value !== focus) this.sequence.reset();
      this.blend.uniforms.focusDistance!.value = focus;
      if (this.depth && lens) {
        lens.prepare(camera, width, height, stillId !== undefined);
        this.blend.uniforms.ballGuard!.value = this.display.uniforms.ballGuard!.value = lens.guard;
        this.display.uniforms.priorClip!.value = lens.priorClip;
        this.display.uniforms.shutter!.value = lens.shutter;
      }
      const source = this.capture(renderer, scene, camera, stillId, fits, occlusion);
      if (glare > 0 && !this.glareRejected && this.haloExposure !== renderer.toneMappingExposure) {
        try {
          this.scatter(renderer, source);
        } catch (error) {
          if (!(error instanceof IncompleteTarget)) throw error;
          // The scene is already resolved. Keep the same camera sample,
          // contact shadows and AA even if a quarter-size buffer failed.
          renderer.setRenderTarget(null);
          this.releaseGlare();
          this.glareRejected = true;
        }
      }
      this.display.uniforms.halo!.value = glare > 0 && !this.glareRejected ? this.a.texture : null;
      this.display.uniforms.amount!.value = this.glareRejected ? 0 : glare;
      this.contacts(this.display, camera, this.accumulated ? 0 : occlusion);
      this.display.uniforms.focusDistance!.value = this.accumulated ? 0 : focus;
      this.display.uniforms.resample!.value = Math.min(1, smoothing / .65, Math.max(0, (1 - renderer.getPixelRatio()) * 5));
      this.display.uniforms.stepUV!.value.set(.5 / width, .5 / height);
      this.display.uniforms.smoothing!.value = this.accumulated ? 0 : smoothing;
      this.draw(renderer, this.display, source, null);
    } finally {
      renderer.setRenderTarget(null);
    }
  }

  private scatter(renderer: WebGLRenderer, source: WebGLRenderTarget) {
    const { width, height } = source;
    const w = Math.ceil(width / 4), h = Math.ceil(height / 4);
    this.a.setSize(w, h);
    this.b.setSize(w, h);
    this.down.uniforms.exposure!.value = renderer.toneMappingExposure;
    this.draw(renderer, this.down, source, this.a);
    if (this.shortSide !== Math.min(width, height)) {
      this.shortSide = Math.min(width, height);
      const { centre, taps } = scatterKernel(this.shortSide);
      this.blur.uniforms.centre = { value: centre };
      this.blur.uniforms.taps = { value: taps };
    }
    this.blur.uniforms.stepUV!.value.set(1 / w, 0);
    this.draw(renderer, this.blur, this.a, this.b);
    this.blur.uniforms.stepUV!.value.set(0, 1 / h);
    this.draw(renderer, this.blur, this.b, this.a);
    this.haloExposure = renderer.toneMappingExposure;
  }

  private draw(renderer: WebGLRenderer, shader: ShaderMaterial, source: WebGLRenderTarget, target: WebGLRenderTarget | null) {
    this.screen.material = shader;
    shader.uniforms.source!.value = source.texture;
    this.bind(renderer, target);
    // Every optical pass covers its attachment with depth tests disabled.
    // Only the history blend reads the previous colour, which must survive.
    const automatic = renderer.autoClear;
    renderer.autoClear = false;
    try {
      renderer.render(this.screen, this.lens);
    } finally {
      renderer.autoClear = automatic;
    }
  }

  dispose() {
    this.releaseHistory();
    for (const resource of [this.blend, this.image, this.a, this.b, this.down, this.blur, this.display, this.screen.geometry])
      resource.dispose();
  }
}
