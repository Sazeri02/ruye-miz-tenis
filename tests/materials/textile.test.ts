import { expect, it } from 'vitest';
import {
  DataTexture, Group, PerspectiveCamera, Scene, ShaderLib, Texture,
  type Vector4, type WebGLRenderer,
} from 'three';
import { createAthlete } from '../../src/characters';
import { bindGarment } from '../../src/cloth';
import { createMaterialLibrary } from '../../src/materials';

it.each(['medium', 'high'] as const)('keeps the mean %s knit dye and roughness stable across seeds', quality => {
  for (const seed of [7, 13, 91]) {
    const library = createMaterialLibrary({ quality, seed });
    const shirt = library.instantiate('textile', { vertexColors: true });
    const plain = library.instantiate('textile', { vertexColors: true, uv: false });
    const albedo = (shirt.map as DataTexture).image.data;
    const relief = (shirt.roughnessMap as DataTexture).image.data;
    const count = albedo.length / 4;
    let linear = 0, roughness = 0, clipped = 0;
    for (let i = 0; i < count; i++) {
      const dye = albedo[i * 4] / 255;
      linear += ((dye + 0.055) / 1.055) ** 2.4;
      roughness += relief[i * 2 + 1] / 255;
      if (dye === 1) clipped++;
    }
    expect(Math.abs(linear / count * 1.215 - 1)).toBeLessThan(0.01);
    expect(Math.abs(roughness / count * shirt.roughness - plain.roughness)).toBeLessThan(0.005);
    expect(clipped / count).toBeLessThan(0.02);
    shirt.dispose();
    plain.dispose();
    library.dispose();
  }
});

it.each(['match', 'compact'] as const)('anchors %s seams to the cloth cut and clears them on unbind', detail => {
  const library = createMaterialLibrary({ quality: detail === 'match' ? 'high' : 'medium' });
  const athlete = createAthlete(0, detail, library);
  const stride = detail === 'match' ? 25 : 17;
  const renderer = {} as WebGLRenderer;
  for (const kind of ['jersey', 'shorts'] as const) {
    const mesh = athlete.meshes[kind];
    const material = mesh.material;
    const shader = { ...ShaderLib.physical, uniforms: {} as Record<string, { value: unknown }> };
    material.onBeforeCompile(shader as Parameters<typeof material.onBeforeCompile>[0], renderer);
    const inspect = (geometry = mesh.geometry) => {
      material.onBeforeRender(renderer, new Scene(), new PerspectiveCamera(), geometry, mesh, new Group());
      return shader.uniforms.studioPanels.value as Vector4[];
    };
    const shorts = kind === 'shorts';
    expect(inspect()[0].x).toBe(0);
    const cloth = bindGarment(mesh, kind);
    const { uv } = mesh.geometry.attributes;
    const original = uv.array.slice();
    const cut = inspect();
    const [body, left, right] = cut;
    expect(shader.uniforms.studioShorts.value).toBe(shorts);
    expect(body.x).toBe((shorts ? 6 : 27) * stride);
    expect(body.y / 42).toBeCloseTo(Math.round(body.y / 42), 4);
    expect(body.z).toBeCloseTo(uv.getY((shorts ? 4 : 20) * stride) * 672);
    expect(right.x).toBe(uv.count);
    expect(left.z).toBeCloseTo(uv.getY(body.x + 4 * stride) * 672);
    expect(right.z).toBeCloseTo(uv.getY(left.x + 4 * stride) * 672);
    if (shorts) {
      // Both rows of stitching must bracket the outer strip, including
      // the narrower one-column panel on the compact athlete.
      const centre = (stride - 1) / 4;
      const width = detail === 'match' ? 1 : 0;
      for (const [leg, i] of [[left, body.x + centre], [right, left.x + 3 * centre]] as const) {
        expect(leg.y).toBeGreaterThan(uv.getX(i - width - 1) * 840);
        expect(leg.y).toBeLessThan(uv.getX(i - width) * 840);
        expect(leg.w).toBeGreaterThan(uv.getX(i + width) * 840);
        expect(leg.w).toBeLessThan(uv.getX(i + width + 1) * 840);
      }
    }
    athlete.bones.chest.rotation.x += 0.18;
    athlete.root.updateMatrixWorld(true);
    cloth.update(1 / 60);
    expect(inspect()).toBe(cut);
    expect(uv.array).toEqual(original);
    // A malformed final cuff must disable the whole layout. Rendering a
    // different island with this material must not carry over a prior cut.
    const altered = mesh.geometry.clone();
    altered.attributes.uv.setY(left.x + 4 * stride, 0);
    expect(inspect(altered)[0].x).toBe(0);
    expect(shader.uniforms.studioShorts.value).toBe(false);
    altered.dispose();
    const map = material.map!;
    map.offset.x = 0.25;
    expect(inspect()[0].x).toBe(0);
    map.offset.x = 0;
    const repeat = map.repeat.clone();
    map.repeat.y *= 0.5;
    expect(inspect()[0].x).toBe(0);
    map.repeat.copy(repeat);
    material.map = new Texture();
    expect(inspect()[0].x).toBe(0);
    expect(shader.uniforms.studioShorts.value).toBe(false);
    material.map.dispose();
    material.map = map;
    expect(inspect()).toBe(cut);
    cloth.dispose();
    expect(inspect()[0].x).toBe(0);
  }
  athlete.dispose();
  library.dispose();
});
