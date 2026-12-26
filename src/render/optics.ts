import {
  HalfFloatType, Mesh, NoBlending, OrthographicCamera, PlaneGeometry,
  ShaderMaterial, Vector2, WebGLRenderTarget,
  type Camera, type Scene, type WebGLRenderer,
} from 'three';

const vertexShader = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }`;

const gather = /* glsl */ `
  uniform sampler2D source;
  uniform vec2 stepUV;
  uniform float exposure;
  varying vec2 vUv;
  vec3 highlights(vec2 p) {
    vec3 c = texture2D(source, p).rgb;
    float peak = max(c.r, max(c.g, c.b)) * exposure;
    // Keep white paint out of the veil. Cap extreme emitters before filtering.
    return min(c, vec3(12. / exposure)) * smoothstep(1.35, 3., peak);
  }
  void main() {
    vec2 a = stepUV;
    vec2 b = vec2(a.x, -a.y);
    gl_FragColor = vec4(.25 * (highlights(vUv + a) + highlights(vUv - a)
                             + highlights(vUv + b) + highlights(vUv - b)), 1.);
  }`;

const diffuse = /* glsl */ `
  uniform sampler2D source;
  uniform vec2 stepUV;
  varying vec2 vUv;
  void main() {
    vec3 c = .375 * texture2D(source, vUv).rgb;
    c += .25 * (texture2D(source, vUv + stepUV).rgb + texture2D(source, vUv - stepUV).rgb);
    c += .0625 * (texture2D(source, vUv + 2. * stepUV).rgb + texture2D(source, vUv - 2. * stepUV).rgb);
    gl_FragColor = vec4(c, 1.);
  }`;

const finish = /* glsl */ `
  uniform sampler2D source;
  uniform sampler2D halo;
  uniform float amount;
  varying vec2 vUv;
  void main() {
    gl_FragColor = texture2D(source, vUv);
    gl_FragColor.rgb += amount * texture2D(halo, vUv).rgb;
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <dithering_fragment>
  }`;

function pass(fragmentShader: string, final = false) {
  return new ShaderMaterial({
    uniforms: {
      source: { value: null }, stepUV: { value: new Vector2() },
      exposure: { value: 1 }, halo: { value: null }, amount: { value: 0 },
    },
    vertexShader, fragmentShader: final ? '#include <common>\n#include <dithering_pars_fragment>\n' + fragmentShader : fragmentShader,
    blending: NoBlending, depthWrite: false, depthTest: false,
    toneMapped: final, dithering: final,
  });
}

// All intermediate textures are scene-linear. Only the display pass applies the transfer function.
export class Optics {
  private readonly image: WebGLRenderTarget;
  private readonly a = new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false });
  private readonly b = this.a.clone();
  private readonly down = pass(gather);
  private readonly blur = pass(diffuse);
  private readonly display = pass(finish, true);
  private readonly quad = new Mesh(new PlaneGeometry(2, 2), this.down);
  private readonly lens = new OrthographicCamera(-1, 1, 1, -1, 0, 1);

  constructor(readonly samples: number) {
    this.image = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples, resolveDepthBuffer: false });
    this.quad.frustumCulled = false;
  }

  render(renderer: WebGLRenderer, scene: Scene, camera: Camera, glare: number) {
    const { width, height } = renderer.domElement;
    this.image.setSize(width, height);
    try {
      renderer.setRenderTarget(this.image);
      renderer.render(scene, camera);
      if (glare > 0) {
        const w = Math.ceil(width / 4), h = Math.ceil(height / 4);
        this.a.setSize(w, h);
        this.b.setSize(w, h);
        this.down.uniforms.exposure!.value = renderer.toneMappingExposure;
        this.down.uniforms.stepUV!.value.set(1 / width, 1 / height);
        this.draw(renderer, this.down, this.image, this.a);
        this.blur.uniforms.stepUV!.value.set(1 / w, 0);
        this.draw(renderer, this.blur, this.a, this.b);
        this.blur.uniforms.stepUV!.value.set(0, 1 / h);
        this.draw(renderer, this.blur, this.b, this.a);
      }
      this.display.uniforms.halo!.value = glare > 0 ? this.a.texture : null;
      this.display.uniforms.amount!.value = glare;
      this.draw(renderer, this.display, this.image, null);
    } finally {
      renderer.setRenderTarget(null);
    }
  }

  private draw(renderer: WebGLRenderer, shader: ShaderMaterial, source: WebGLRenderTarget, target: WebGLRenderTarget | null) {
    this.quad.material = shader;
    shader.uniforms.source!.value = source.texture;
    renderer.setRenderTarget(target);
    renderer.render(this.quad, this.lens);
  }

  dispose() {
    for (const resource of [this.image, this.a, this.b, this.down, this.blur, this.display, this.quad.geometry])
      resource.dispose();
  }
}
