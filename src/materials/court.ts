import type { MaterialLibrary } from './index';

/** Original colourways for matte flooring, painted MDF, edge trim and inlays. */
export const courtPalettes = {
  blue: { table: 0x145788, floor: 0x333941, edge: 0x10263e, line: 0xf3f6fa },
  graphite: { table: 0x282e36, floor: 0x416263, edge: 0xe45325, line: 0xf5f4ef },
} as const;

export type CourtPalette = keyof typeof courtPalettes;

/** All returned materials are borrowed. Supply the playing lines as separate geometry. */
export function courtFinish(library: MaterialLibrary, palette: CourtPalette = 'blue') {
  const colors = courtPalettes[palette];
  return {
    table: library.get('table', colors.table),
    floor: library.get('floor', colors.floor),
    edge: library.get('table', colors.edge),
    line: library.get('table', colors.line),
  };
}

/** Borrow only the coating, preserving an arena's custom colours and line shader.
 * Assign to a UV-mapped MeshStandardMaterial before its first render.
 */
export function tableCoating(library: MaterialLibrary) {
  const { map, bumpMap, bumpScale, roughnessMap, roughness } = library.get('table');
  return { map, bumpMap, bumpScale, roughnessMap, roughness };
}
