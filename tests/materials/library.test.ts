import { describe, expect, it, vi } from 'vitest';
import { DataTexture, MeshPhysicalMaterial, NoColorSpace, RepeatWrapping, RGFormat, RGBAFormat, Scene, SRGBColorSpace } from 'three';
import type { StudioContext } from '../../src/contracts';
import { createMaterialLibrary, createModule, materialsFor, surfaces } from '../../src/materials';

describe('surface library', () => {
  it.each(['low', 'medium', 'high'] as const)('builds all %s recipes within the texture budget', quality => {
    const library = createMaterialLibrary({ quality });
    const maps = new Set<DataTexture>();
    for (const surface of surfaces) {
      const material = library.get(surface);
      expect(material.metalness).toBe(0);
      expect(material.roughness).toBeGreaterThan(0);
      expect(material.roughness).toBeLessThanOrEqual(1);
      expect(material.transparent).toBe(surface === 'sweat');
      if (material.map) expect(material.map.colorSpace).toBe(SRGBColorSpace);
      if (material.roughnessMap) {
        expect(material.roughnessMap.colorSpace).toBe(NoColorSpace);
        expect(material.roughnessMap.format).toBe(
          quality === 'high' && surface === 'skin' ? RGBAFormat : RGFormat,
        );
      }
      if (material.bumpMap) {
        expect(quality).toBe('high');
        expect(material.bumpMap).toBe(material.roughnessMap);
      }
      for (const map of [material.map, material.roughnessMap]) {
        if (!map) continue;
        expect(map.wrapS).toBe(RepeatWrapping);
        expect(map.generateMipmaps).toBe(true);
        maps.add(map as DataTexture);
      }
    }
    const bytes = [...maps].reduce((n, map) => n + map.image.data.byteLength, 0);
    expect(bytes).toBe({ low: 32768, medium: 499712, high: 2031616 }[quality]);
    expect(library.get('hair') instanceof MeshPhysicalMaterial).toBe(quality === 'high');
    library.dispose();
  });

  it('shares maps across colour variants and releases them once', () => {
    const lib = createMaterialLibrary();
    const red = lib.get('rubber');
    const black = lib.get('rubber', '#191a1d');
    expect(lib.get('rubber', 0x191a1d)).toBe(black);
    expect(black).not.toBe(red);
    expect(black.map).toBe(red.map);
    const release = vi.spyOn(red.map!, 'dispose');
    const dispose = vi.spyOn(black, 'dispose');
    lib.dispose();
    lib.dispose();
    expect(release).toHaveBeenCalledTimes(1);
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(() => lib.get('wood')).toThrow(/disposed/);
  });

  it('bakes deterministic grain regardless of the order of requests', () => {
    function sample(seed: number, warm: boolean) {
      const library = createMaterialLibrary({ seed });
      if (warm) library.get('skin');
      const pixels = (library.get('wood').map as DataTexture).image.data;
      library.dispose();
      return pixels;
    }
    expect(sample(4, false)).toEqual(sample(4, true));
    expect(sample(4, false)).not.toEqual(sample(5, false));
  });

  it('orients the pupil along local +Z only', () => {
    const library = createMaterialLibrary();
    const { data, width, height } = (library.get('eye').map as DataTexture).image;
    const equator = (u: number) => data[4 * (width * (height / 2) + Math.floor(width * u))];
    expect(equator(0.25)).toBeLessThan(25);
    expect(equator(0.3)).toBeGreaterThan(50);
    expect(equator(0.75)).toBeGreaterThan(200);
    library.dispose();
  });

  it('keeps a soft limbal edge and equal angular sampling in close shots', () => {
    const lib = createMaterialLibrary({ quality: 'high' });
    const { data, width, height } = (lib.get('eye').map as DataTexture).image;
    expect(width).toBe(height * 2);
    const red = Array.from({ length: 55 }, (_, k) =>
      data[4 * (width * (height / 2) + width / 4 + k)]);
    expect(red.filter((value, i) => i > 35 && value > 50 && value < 210).length).toBeGreaterThanOrEqual(2);
    expect(Math.max(...red.slice(16, 32)) - Math.min(...red.slice(16, 32))).toBeGreaterThan(18);
    lib.dispose();
  });

  it('isolates resources by scene and survives remounting', () => {
    const ctx = { scene: new Scene(), renderer: { capabilities: { maxTextureSize: 4096 } } } as StudioContext;
    const first = createModule(ctx);
    expect(materialsFor(ctx.scene)).toBe(first);
    expect(() => createModule(ctx)).toThrow(/already/);
    first.dispose();
    expect(() => materialsFor(ctx.scene)).toThrow(/Initialize/);
    const next = createModule(ctx, { quality: 'low' });
    first.dispose();
    expect(materialsFor(ctx.scene).quality).toBe('low');
    next.dispose();
  });
});

it('applies local shader edits without modifying other surfaces or global shader chunks', async () => {
  const { ShaderLib, ShaderChunk } = await import('three');
  const original = ShaderChunk.lights_physical_pars_fragment;
  const lib = createMaterialLibrary({ quality: 'high' });
  function shaderFor(surface: 'skin' | 'sweat' | 'table') {
    const material = lib.get(surface);
    const shader = { fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
    material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0], {} as StudioContext['renderer']);
    return shader.fragmentShader;
  }
  expect(shaderFor('skin')).toContain('diffuseWrap');
  expect(shaderFor('sweat')).toContain('reflectedLamp');
  expect(shaderFor('table')).toBe(ShaderLib.physical.fragmentShader);
  expect(ShaderChunk.lights_physical_pars_fragment).toBe(original);
  lib.dispose();
});

it('keeps grain contrast across the handle stronger than along its length', () => {
  const lib = createMaterialLibrary({ quality: 'high' });
  const { data, width, height } = (lib.get('wood').map as DataTexture).image;
  let across = 0, along = 0;
  for (let y = 0; y < height - 1; y++) {
    for (let x = 0; x < width - 1; x++) {
      const i = 4 * (y * width + x);
      across += Math.abs(data[i] - data[i + 4]);
      along += Math.abs(data[i] - data[i + 4 * width]);
    }
  }
  expect(across).toBeGreaterThan(along * 2);
  lib.dispose();
});

it.each(['medium', 'high'] as const)('bounds the %s ball print to a small front patch', quality => {
  const lib = createMaterialLibrary({ quality });
  const { width, height, data } = (lib.get('ball').map as DataTexture).image;
  let dark = 0;
  for (let i = 0; i < width * height; i++) {
    if (data[4 * i] > 180) continue;
    dark++;
    expect(Math.abs((i % width) / width - 0.25)).toBeLessThan(0.05);
    expect(Math.abs(Math.floor(i / width) / height - 0.5)).toBeLessThan(0.075);
  }
  expect(dark / (width * height)).toBeGreaterThan(0.001);
  expect(dark / (width * height)).toBeLessThan(0.005);
  expect(lib.get('ball').map!.repeat.x).toBe(1);
  lib.dispose();
});

it('gives exposed yarn crowns a lower roughness than recessed interlocks', () => {
  const lib = createMaterialLibrary({ quality: 'high' });
  const { data } = (lib.get('textile').roughnessMap as DataTexture).image;
  let high = 0, low = 0, highCount = 0, lowCount = 0;
  for (let i = 0; i < data.length; i += 2) {
    if (data[i] > 180) { high += data[i + 1]; highCount++; }
    if (data[i] < 80) { low += data[i + 1]; lowCount++; }
  }
  expect(highCount).toBeGreaterThan(1000);
  expect(lowCount).toBeGreaterThan(1000);
  expect(high / highCount).toBeLessThan(low / lowCount - 15);
  lib.dispose();
});

it('slices map generation without exposing partially initialized textures', () => {
  const lib = createMaterialLibrary({ quality: 'high' });
  const reference = createMaterialLibrary({ quality: 'high' });
  let time = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => time++);
  try {
    expect(lib.prepare(['eye'], 3)).toBe(false);
    const eye = lib.get('eye');
    expect(lib.prepare(['eye'], 3)).toBe(true);
    expect(lib.get('eye')).toBe(eye);
    let slices = 0;
    while (!lib.prepare(['wood', 'ball'], 5) && slices < 100) slices++;
    expect(slices).toBeGreaterThan(1);
    expect(slices).toBeLessThan(100);
    expect(lib.prepare(['skin'], 3)).toBe(false);
  } finally {
    clock.mockRestore();
  }
  for (const kind of ['eye', 'wood', 'ball'] as const) {
    const actual = (lib.get(kind).map as DataTexture).image.data;
    const expected = (reference.get(kind).map as DataTexture).image.data;
    expect(Buffer.from(actual).equals(Buffer.from(expected))).toBe(true);
  }
  lib.dispose();
  reference.dispose();
  expect(() => lib.prepare()).toThrow(/disposed/);
});

it('prepares only requested and enabled maps and rejects invalid budgets', () => {
  const lib = createMaterialLibrary({ quality: 'low' });
  expect(lib.prepare(['sweat', 'table', 'floor'])).toBe(true);
  expect(() => lib.prepare(['eye'], 0)).toThrow(RangeError);
  lib.dispose();
});

it('supports independently owned materials without losing custom shading or sharing edits', () => {
  const lib = createMaterialLibrary({ quality: 'high' });
  for (const kind of ['skin', 'sweat'] as const) {
    const shared = lib.get(kind);
    const instance = lib.instantiate(kind);
    expect(instance.customProgramCacheKey()).toBe(shared.customProgramCacheKey());
    expect(instance.customProgramCacheKey()).toMatch(/^studio/);
    expect(instance.map).toBe(shared.map);
    instance.roughness = 1;
    expect(shared.roughness).toBeLessThan(1);
    instance.dispose();
  }
  const skin = lib.instantiate('skin', { vertexColors: true, uv: false });
  const hair = lib.instantiate('hair', { uv: false }) as MeshPhysicalMaterial;
  expect(skin.map).toBeNull();
  expect(skin.vertexColors).toBe(true);
  expect(skin.color.getHex()).toBe(0xffffff);
  expect(hair.anisotropy).toBe(0);
  const spy = vi.spyOn(skin, 'dispose');
  lib.dispose();
  expect(spy).not.toHaveBeenCalled();
  skin.dispose();
  hair.dispose();
});

it('retains distinct linear tints even when sRGB bytes round to the same values', async () => {
  const { Color } = await import('three');
  const lib = createMaterialLibrary();
  const a = new Color(0.2, 0.3, 0.4);
  const b = new Color(0.2001, 0.3, 0.4);
  expect(a.getHex()).toBe(b.getHex());
  expect(lib.get('skin', a)).not.toBe(lib.get('skin', b));
  expect(lib.get('skin', a.clone())).toBe(lib.get('skin', a));
  lib.dispose();
});

it('tints cloth sheen after texture and vertex paint are applied', async () => {
  const { ShaderLib } = await import('three');
  const lib = createMaterialLibrary({ quality: 'high' });
  const shirt = lib.instantiate('textile', { vertexColors: true });
  const shader = { fragmentShader: ShaderLib.physical.fragmentShader, uniforms: {} };
  shirt.onBeforeCompile(shader as Parameters<typeof shirt.onBeforeCompile>[0], {} as StudioContext['renderer']);
  const source = shader.fragmentShader;
  expect(source.indexOf('vec3 fiberTint')).toBeGreaterThan(source.indexOf('#include <color_fragment>'));
  expect(source.indexOf('material.sheenColor *= mix')).toBeLessThan(source.indexOf('#include <lights_fragment_begin>'));
  shirt.dispose();
  lib.dispose();
});

it.each([
  [16384, true, 'medium'], [8192, false, 'high'], [2048, false, 'low'],
] as const)('chooses quality at mount for %i texture size and coarse pointer %s', (size, coarse, expected) => {
  const ctx = {
    scene: new Scene(),
    renderer: { capabilities: { maxTextureSize: size } },
    canvas: { ownerDocument: { defaultView: { matchMedia: () => ({ matches: coarse }) } } },
  } as unknown as StudioContext;
  const module = createModule(ctx);
  expect(module.quality).toBe(expected);
  module.dispose();
  const explicit = createModule(ctx, { quality: 'high' });
  expect(explicit.quality).toBe('high');
  explicit.dispose();
});

it('separates court palettes while reusing the same finish maps and maintaining line contrast', async () => {
  const { courtFinish } = await import('../../src/materials');
  const library = createMaterialLibrary();
  const blue = courtFinish(library);
  const graphite = courtFinish(library, 'graphite');
  expect(blue.floor.map).toBe(graphite.floor.map);
  expect(blue.table.map).toBe(graphite.line.map);
  expect(blue.table.color.b).toBeGreaterThan(blue.table.color.r);
  expect(graphite.edge.color.r).toBeGreaterThan(graphite.edge.color.g * 4);
  for (const palette of [blue, graphite]) {
    expect(palette.floor.roughness).toBeGreaterThan(0.7);
    expect(palette.line.color.g).toBeGreaterThan(6 * palette.table.color.g);
  }
  library.dispose();
});

it('keeps flooring matte and limits coarse colour variation across the entire tile', () => {
  const lib = createMaterialLibrary({ quality: 'high' });
  const floor = lib.get('floor');
  const { data, width, height } = (floor.map as DataTexture).image;
  const relief = (floor.roughnessMap as DataTexture).image.data;
  const means = [];
  let min = 255;
  for (let y = 0; y < height; y += 16) {
    for (let x = 0; x < width; x += 16) {
      let total = 0;
      for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) {
        const index = (y + j) * width + x + i;
        total += data[index * 4];
        min = Math.min(min, relief[index * 2 + 1]);
      }
      means.push(total / 256);
    }
  }
  expect(Math.max(...means) - Math.min(...means)).toBeLessThan(2.5);
  expect(floor.roughness * min / 255).toBeGreaterThan(0.62);
  lib.dispose();
});

it('supplies skinning-ready unit hair tangents even at growth-axis poles', async () => {
  const { SphereGeometry, Vector3 } = await import('three');
  const { hairTangents } = await import('../../src/materials');
  const geom = new SphereGeometry(1, 16, 8);
  const tangents = hairTangents(geom);
  const normal = new Vector3(), tangent = new Vector3();
  for (let i = 0; i < tangents.count; i++) {
    normal.fromBufferAttribute(geom.attributes.normal, i);
    tangent.fromBufferAttribute(tangents, i);
    expect(tangent.length()).toBeCloseTo(1, 5);
    expect(tangent.dot(normal)).toBeCloseTo(0, 5);
    expect(tangents.getW(i)).toBe(1);
  }
  expect(geom.hasAttribute('tangent')).toBe(false);
  expect(() => hairTangents(geom, new Vector3())).toThrow(RangeError);
  const lib = createMaterialLibrary({ quality: 'high' });
  const hair = lib.instantiate('hair', { uv: false, hairTangents: true }) as MeshPhysicalMaterial;
  expect(hair.anisotropy).toBeGreaterThan(0);
  expect(hair.anisotropyRotation).toBe(0);
  expect(hair.map).toBeNull();
  hair.dispose();
  lib.dispose();
  geom.dispose();
});

it('makes progress when the host clock advances more than the requested budget', () => {
  const lib = createMaterialLibrary({ quality: 'low' });
  let time = 0;
  const clock = vi.spyOn(performance, 'now').mockImplementation(() => time += 10);
  try {
    let completed = false;
    for (let i = 0; i < 20 && !completed; i++) completed = lib.prepare(['eye'], 0.1);
    expect(completed).toBe(true);
  } finally {
    clock.mockRestore();
    lib.dispose();
  }
});

it('projects relief in bind space only on UV-free high skin', async () => {
  const { ShaderLib } = await import('three');
  const lib = createMaterialLibrary({ quality: 'high' });
  const skin = lib.instantiate('skin', { vertexColors: true, uv: false });
  expect(skin.bumpMap).toBe(lib.get('skin').bumpMap);
  expect(skin.customProgramCacheKey()).not.toBe(lib.get('skin').customProgramCacheKey());
  const shader = {
    uniforms: {},
    fragmentShader: ShaderLib.physical.fragmentShader,
    vertexShader: ShaderLib.physical.vertexShader,
  };
  skin.onBeforeCompile(shader as Parameters<typeof skin.onBeforeCompile>[0], {} as StudioContext['renderer']);
  expect(shader.vertexShader).toContain('skinBindPosition = position');
  expect(shader.vertexShader.indexOf('skinBindPosition = position')).toBeLessThan(
    shader.vertexShader.indexOf('#include <skinning_vertex>'));
  expect(shader.fragmentShader).toContain('diffuseWrap');
  expect(shader.fragmentShader).toContain('axisWeight');
  skin.dispose();
  lib.dispose();
  const medium = createMaterialLibrary({ quality: 'medium' });
  const fallback = medium.instantiate('skin', { uv: false });
  expect(fallback.bumpMap).toBeNull();
  fallback.dispose();
  medium.dispose();
});

it('encodes wrapped pore slopes without introducing a texture border', () => {
  const lib = createMaterialLibrary({ quality: 'high' });
  const { data, width, height } = (lib.get('skin').bumpMap as DataTexture).image;
  for (const y of [0, 1, height - 1]) for (const x of [0, 1, width - 1]) {
    const sample = (i: number, j: number) => data[4 * (((j + height) % height) * width + (i + width) % width)];
    const offset = 4 * (y * width + x);
    expect(data[offset + 2]).toBe(Math.round(127.5 + (sample(x + 1, y) - sample(x - 1, y)) / 2));
    expect(data[offset + 3]).toBe(Math.round(127.5 + (sample(x, y + 1) - sample(x, y - 1)) / 2));
  }
  lib.dispose();
});

it('allocates only the projected skin relief until the first UV request', () => {
  const lib = createMaterialLibrary({ quality: 'high' });
  const release = vi.spyOn(DataTexture.prototype, 'dispose');
  try {
    const face = lib.instantiate('skin', { uv: false });
    const hand = lib.instantiate('skin', { uv: false });
    expect(hand.bumpMap).toBe(face.bumpMap);
    expect((face.bumpMap as DataTexture).image.data.byteLength).toBe(65536);
    face.dispose();
    hand.dispose();
    lib.dispose();
    expect(release).toHaveBeenCalledTimes(1);
  } finally {
    release.mockRestore();
  }
});

it('upgrades projected skin to UV skin without changing the live relief', () => {
  const lib = createMaterialLibrary({ quality: 'high' });
  const reference = createMaterialLibrary({ quality: 'high' });
  const face = lib.instantiate('skin', { uv: false });
  const release = vi.spyOn(face.bumpMap!, 'dispose');
  lib.prepare(['skin'], 0.001);
  const sleeve = lib.get('skin');
  expect(sleeve.bumpMap).toBe(face.bumpMap);
  expect(sleeve.roughnessMap).toBe(face.bumpMap);
  const expected = reference.get('skin');
  for (const map of ['map', 'bumpMap'] as const) {
    const current = (sleeve[map] as DataTexture).image;
    expect(current.data).toEqual((expected[map] as DataTexture).image.data);
  }
  expect(release).not.toHaveBeenCalled();
  lib.dispose();
  expect(release).toHaveBeenCalledTimes(1);
  face.dispose();
  reference.dispose();
});

it.each(['medium', 'high'] as const)('keeps the %s rubber centre smoother than its rim', async quality => {
  const { paddleFinish } = await import('../../src/materials');
  const lib = createMaterialLibrary({ quality });
  const { wood, red, black } = paddleFinish(lib);
  expect(red.map).toBe(black.map);
  expect(red.map!.repeat.toArray()).toEqual([1, 1]);
  expect(wood.map).not.toBe(red.map);
  const { width, height, data } = (red.roughnessMap as DataTexture).image;
  const centre = [], edge = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const r = Math.hypot((x + 0.5) / width - 0.5, (y + 0.5) / height - 0.5);
    const roughness = data[2 * (y * width + x) + 1] * red.roughness / 255;
    if (r < 0.1) centre.push(roughness);
    if (r > 0.44 && r < 0.49) edge.push(roughness);
  }
  const mean = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length;
  expect(mean(centre)).toBeGreaterThan(0.42);
  expect(mean(edge) - mean(centre)).toBeGreaterThan(0.08);
  lib.dispose();
});

it.each(['medium', 'high'] as const)('preserves arena paint and matte %s finish', async quality => {
  const { tableCoating } = await import('../../src/materials');
  const lib = createMaterialLibrary({ quality });
  const coating = tableCoating(lib);
  expect(coating).not.toHaveProperty('color');
  expect(coating).not.toHaveProperty('onBeforeCompile');
  const { data } = (coating.roughnessMap as DataTexture).image;
  let min = 1, sum = 0;
  for (let i = 1; i < data.length; i += 2) {
    const roughness = coating.roughness * data[i] / 255;
    sum += roughness;
    min = Math.min(min, roughness);
  }
  expect(min).toBeGreaterThan(0.70);
  expect(2 * sum / data.length).toBeGreaterThan(0.75);
  lib.dispose();
});

it('uses a transported growth axis for painted hair without a UV or tangent attribute', () => {
  const lib = createMaterialLibrary({ quality: 'high' });
  const options = { uv: false, vertexColors: true };
  const hair = lib.instantiate('hair', options) as MeshPhysicalMaterial;
  const groomed = lib.instantiate('hair', { ...options, hairTangents: true });
  expect(hair.customProgramCacheKey()).not.toBe(groomed.customProgramCacheKey());
  expect(hair.anisotropyRotation).toBe(0);
  expect(hair.anisotropy).toBeGreaterThan(0);
  expect(hair.map).toBeNull();
  hair.dispose();
  groomed.dispose();
  lib.dispose();
});

it.each(['high', 'medium', 'low'] as const)('keeps painted %s socket shading separate from UV globes', quality => {
  const lib = createMaterialLibrary({ quality });
  const painted = lib.instantiate('eye', { uv: false, vertexColors: true });
  expect(painted.map).toBeNull();
  expect(painted.vertexColors).toBe(true);
  expect(painted.customProgramCacheKey()).not.toBe(lib.get('eye').customProgramCacheKey());
  painted.dispose();
  lib.dispose();
});

it('accounts for the outer eye film only once in the high painted finish', () => {
  const lib = createMaterialLibrary({ quality: 'high' });
  const painted = lib.instantiate('eye', { uv: false, vertexColors: true }) as MeshPhysicalMaterial;
  expect(painted.clearcoat).toBe(1);
  const f0 = (ior: number) => ((ior - 1) / (ior + 1)) ** 2;
  const film = f0(1.333);
  expect(film + (1 - film) * f0(painted.ior)).toBeLessThan(0.021);
  expect((lib.get('eye') as MeshPhysicalMaterial).ior).toBeCloseTo(1.376);
  painted.dispose();
  lib.dispose();
});
