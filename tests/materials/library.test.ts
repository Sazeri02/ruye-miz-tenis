import { describe, expect, it, vi } from 'vitest';
import { DataTexture, MeshPhysicalMaterial, NoColorSpace, RepeatWrapping, Scene, SRGBColorSpace } from 'three';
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
      if (material.roughnessMap) expect(material.roughnessMap.colorSpace).toBe(NoColorSpace);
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
    expect(bytes).toBe({ low: 16384, medium: 278528, high: 1114112 }[quality]);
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
