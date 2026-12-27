import {
  ACESFilmicToneMapping, CustomToneMapping, NeutralToneMapping, NoToneMapping, ShaderChunk, type ToneMapping,
} from 'three';
import { expect, it } from 'vitest';
import { withBroadcastGrade } from '../../src/render/grade';

const stock = ShaderChunk.tonemapping_pars_fragment;

function renderer(toneMapping: ToneMapping = NeutralToneMapping) {
  return { toneMapping, toneMappingExposure: .9 };
}

it('uses the Three custom slot only for the synchronous venue draw and restores it on error', () => {
  const first = renderer(), second = renderer();
  expect(() => withBroadcastGrade(first, id => {
    expect(id).toBe('held');
    expect(first.toneMapping).toBe(CustomToneMapping);
    const active = ShaderChunk.tonemapping_pars_fragment;
    expect(active).not.toBe(stock);
    withBroadcastGrade(second, () => {
      expect(second.toneMapping).toBe(CustomToneMapping);
      expect(ShaderChunk.tonemapping_pars_fragment).toBe(active);
    });
    expect(second.toneMapping).toBe(NeutralToneMapping);
    expect(ShaderChunk.tonemapping_pars_fragment).toBe(active);
    throw Error('failed draw');
  }, 'held')).toThrow('failed draw');
  expect(first.toneMapping).toBe(NeutralToneMapping);
  expect(first.toneMappingExposure).toBe(.9);
  expect(ShaderChunk.tonemapping_pars_fragment).toBe(stock);
});

it.each([NoToneMapping, ACESFilmicToneMapping, CustomToneMapping])('honours mapping %i', mapping => {
  const target = renderer(mapping);
  let calls = 0;
  withBroadcastGrade(target, () => {
    calls++;
    expect(target.toneMapping).toBe(mapping);
    expect(ShaderChunk.tonemapping_pars_fragment).toBe(stock);
  });
  expect(calls).toBe(1);
});

it('leaves a replacement chunk to its owner', () => {
  const target = renderer();
  const other = stock + '\n// host-defined tone mapper';
  try {
    ShaderChunk.tonemapping_pars_fragment = other;
    withBroadcastGrade(target, () => {
      expect(target.toneMapping).toBe(NeutralToneMapping);
      expect(ShaderChunk.tonemapping_pars_fragment).toBe(other);
    });
    expect(ShaderChunk.tonemapping_pars_fragment).toBe(other);
  } finally {
    ShaderChunk.tonemapping_pars_fragment = stock;
  }
});
