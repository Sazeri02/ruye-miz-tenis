import { applyPlainShell } from './shell';
import { createBallPrint } from './spin';
import { createMoistureResponse } from './moisture';
import { applyCompactPortrait } from './portrait';
import { applyPaintedEye } from './iris';
import { applyCompactHair, applyHairFlow, applyBeadOptics, applySkinDiffusion, applyFiberSheen, applyProjectedSkin, preserveTextilePaint } from './optics';
import type { InputCommand, Snapshot, StudioContext, StudioModule } from '../contracts';
import { Color, MeshPhysicalMaterial, MeshStandardMaterial, type ColorRepresentation, type DataTexture, type Scene } from 'three';
import { bakeSurface, type Surface } from './procedural';

export type { Surface };
export type MaterialQuality = 'low' | 'medium' | 'high';
export interface MaterialOptions {
  quality?: MaterialQuality;
  seed?: number;
}

export interface InstanceOptions {
  tint?: ColorRepresentation;
  /** Preserve colours authored directly on the mesh. Defaults tint to white. */
  vertexColors?: boolean;
  /** Set false for generated or imported geometry without texture coordinates. */
  uv?: boolean;
  /** Presence of an explicit tangent attribute running along the hair. */
  hairTangents?: boolean;
}

interface Recipe {
  color: number;
  roughness: number;
  bump: number;
  repeat: readonly [number, number];
}

// Repeat counts assume a unit UV island covering the object. Table and floor
// defaults correspond to 1.525 x 2.74 and 7 x 14 metre playing surfaces.
const recipes: Record<Surface, Recipe> = {
  skin:    { color: 0xc68560, roughness: 0.60, bump: 0.19, repeat: [6, 4] },
  hair:    { color: 0x372720, roughness: 0.52, bump: 0.22, repeat: [5, 1] },
  eye:     { color: 0xffffff, roughness: 0.18, bump: 0,    repeat: [1, 1] },
  rubber:  { color: 0xc91a29, roughness: 0.62, bump: 0.08, repeat: [1, 1] },
  wood:    { color: 0xe0af72, roughness: 0.55, bump: 0.12, repeat: [2, 1] },
  ball:    { color: 0xf9f7ef, roughness: 0.46, bump: 0.02, repeat: [1, 1] },
  table:   { color: 0x174e72, roughness: 0.84, bump: 0.02, repeat: [14, 25] },
  floor:   { color: 0x963b48, roughness: 0.72, bump: 0.09, repeat: [20, 40] },
  textile: { color: 0x2467af, roughness: 0.91, bump: 0.24, repeat: [20, 16] },
  sweat:   { color: 0xf4fcff, roughness: 0.09, bump: 0,    repeat: [1, 1] },
};

export const surfaces = Object.freeze(Object.keys(recipes) as Surface[]);

function configurePhysical(kind: Surface, material: MeshPhysicalMaterial, moisture: { value: number }) {
  switch (kind) {
    case 'skin':
      applySkinDiffusion(material, moisture);
      material.ior = 1.385;
      material.clearcoat = 0.055;
      material.clearcoatRoughness = 0.35;
      break;
    case 'hair':
      material.anisotropy = 0.66;
      material.anisotropyRotation = Math.PI / 2;
      break;
    case 'eye':
      material.ior = 1.376;
      material.clearcoat = 0.45;
      material.clearcoatRoughness = 0.08;
      break;
    case 'textile':
      material.sheen = 0.32;
      material.sheenColor.set(0xffffff);
      applyFiberSheen(material);
      material.sheenRoughness = 0.76;
      break;
    case 'sweat':
      material.ior = 1.333;
      material.clearcoat = 0.75;
      material.clearcoatRoughness = 0.045;
      break;
  }
}

/** One library per scene. Returned materials and maps are borrowed and shared until disposal. */
export function createMaterialLibrary({ quality = 'medium', seed = 13 }: MaterialOptions = {}) {
  const materials = new Map<string, MeshStandardMaterial>();
  type Bake = ReturnType<typeof bakeSurface>;
  const jobs = new Map<Surface, Bake>();
  const textures = new Map<Surface, { map: DataTexture | null; relief: DataTexture | null }>();
  let disposed = false;
  const moisture = { value: 0 };

  /** Configure the shared high-tier film without recompiling any shaders. */
  function setMoisture(amount: number) {
    if (disposed) throw new Error('Material library disposed');
    if (!Number.isFinite(amount)) throw new RangeError('Moisture must be finite');
    moisture.value = Math.max(0, Math.min(1, amount));
  }

  function textured(kind: Surface) {
    return kind !== 'sweat' && (quality !== 'low' || kind === 'eye');
  }

  // A synchronous request can finish a partially prepared job. Only completed
  // maps reach meshes, so an early render never samples uninitialized rows.
  function advance(kind: Surface, deadline: number, projected = false): boolean {
    const cached = textures.get(kind);
    if (!textured(kind) || (cached && (projected || cached.map))) return true;
    let job = jobs.get(kind);
    if (!job) {
      const size = kind === 'eye' || kind === 'ball'
        ? { low: 64, medium: 128, high: 256 }[quality]
        : quality === 'high' ? 128 : 64;
      job = bakeSurface(kind, size, seed, recipes[kind].repeat, projected, cached?.relief);
      jobs.set(kind, job);
    }
    do {
      const step = job.next();
      if (step.done) {
        textures.set(kind, step.value);
        jobs.delete(kind);
        return true;
      }
    } while (deadline === Infinity || performance.now() < deadline);
    return false;
  }

  /** Call once per loading frame until true. Budget is a soft limit in ms. */
  function prepare(requested: readonly Surface[] = surfaces, budgetMs = 3): boolean {
    if (disposed) throw new Error('Material library disposed');
    if (!Number.isFinite(budgetMs) || budgetMs <= 0) throw new RangeError('Expected a positive finite budget');
    const deadline = performance.now() + budgetMs;
    // Even a budget below the clock's resolution must advance one row group.
    let started = false;
    for (const kind of requested) {
      if (!textured(kind) || textures.has(kind)) continue;
      if (started && performance.now() >= deadline) return false;
      if (!advance(kind, deadline)) return false;
      started = true;
    }
    return true;
  }

  function create(kind: Surface, color: Color, uv: boolean, vertexColors: boolean, groomed = false) {
    const recipe = recipes[kind];
    const physical = quality === 'high' && ['hair', 'skin', 'eye', 'textile', 'sweat'].includes(kind);
    const material = physical ? new MeshPhysicalMaterial() : new MeshStandardMaterial();
    material.name = kind + '/' + color.getHexString();
    material.vertexColors = vertexColors;
    material.color.copy(color);
    material.roughness = recipe.roughness;
    // Match the mean knitted roughness when a painted jersey has no surface maps.
    if (kind === 'textile' && vertexColors && (!uv || quality === 'low')) material.roughness *= 0.89;
    if (material instanceof MeshPhysicalMaterial) configurePhysical(kind, material, moisture);

    if (kind === 'ball' && (!uv || quality === 'low')) {
      applyPlainShell(material);
    } else if (kind === 'sweat') {
      // Use small, separate droplet meshes. Avoid a full-scene refraction pass.
      applyBeadOptics(material);
    } else if (!uv && kind === 'skin' && quality === 'high') {
      advance(kind, Infinity, true);
      material.bumpMap = textures.get(kind)!.relief;
      material.bumpScale = recipe.bump;
      applyProjectedSkin(material);
    } else if (!uv && kind === 'skin' && vertexColors) {
      applyCompactPortrait(material, moisture);
    } else if (!uv && kind === 'eye' && vertexColors) {
      if (material instanceof MeshPhysicalMaterial) {
        // Light has already crossed the air/film interface at the outer
        // lobe. Model the much smaller index change underneath the film.
        material.ior = 1.376 / 1.333;
        material.clearcoat = 1;
      }
      applyPaintedEye(material, quality === 'high');
    } else if (!uv && kind === 'hair' && material instanceof MeshPhysicalMaterial) {
      // The built-in anisotropic tangent frame needs UV derivatives.
      if (groomed || vertexColors) {
        material.anisotropyRotation = 0;
        if (!groomed) material.anisotropy = 0.74;
        if (vertexColors) applyHairFlow(material, moisture, groomed);
      } else material.anisotropy = 0;
    } else if (!uv && kind === 'hair' && vertexColors) {
      applyCompactHair(material, moisture);
    } else if (uv && textured(kind)) {
      advance(kind, Infinity);
      const maps = textures.get(kind)!;
      material.map = maps.map;
      if (kind === 'textile' && vertexColors) preserveTextilePaint(material);
      material.roughnessMap = maps.relief;
      if (quality === 'high') {
        material.bumpMap = maps.relief;
        material.bumpScale = recipe.bump;
      }
    }
    return material;
  }

  /** An editable material owned by the caller. Its maps still belong to this library. */
  function instantiate(kind: Surface, { tint, vertexColors = false, uv = true, hairTangents = false }: InstanceOptions = {}) {
    if (disposed) throw new Error('Material library disposed');
    const color = new Color(tint ?? (vertexColors ? 0xffffff : recipes[kind].color));
    return create(kind, color, uv, vertexColors, hairTangents);
  }

  function get(kind: Surface, tint?: ColorRepresentation): MeshStandardMaterial {
    if (disposed) throw new Error('Material library disposed');
    const color = new Color(tint ?? recipes[kind].color);
    // A display-space hex key would alias nearby or HDR linear tints.
    const key = kind + '/' + color.r + '/' + color.g + '/' + color.b;
    const cached = materials.get(key);
    if (cached) return cached;
    const material = create(kind, color, true, false);
    materials.set(key, material);
    return material;
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    for (const material of materials.values()) material.dispose();
    for (const { map, relief } of textures.values()) {
      map?.dispose();
      relief?.dispose();
    }
    materials.clear();
    textures.clear();
    jobs.clear();
  }

  return { get, instantiate, prepare, dispose, setMoisture, quality };
}

export type MaterialLibrary = ReturnType<typeof createMaterialLibrary>;

const byScene = new WeakMap<Scene, MaterialLibrary>();

/** Allows consumers to request materials before the first rendered frame. */
export function materialsFor(scene: Scene): MaterialLibrary {
  const library = byScene.get(scene);
  if (!library) throw new Error('Initialize the materials module before requesting scene materials');
  return library;
}

export function createModule(ctx: StudioContext, options: MaterialOptions = {}): StudioModule & MaterialLibrary {
  if (byScene.has(ctx.scene)) throw new Error('Materials already initialized for this scene');
  // Choose once, before any allocations. Orientation changes do not invalidate
  // materials that the caller has already attached to live meshes.
  const maxSize = ctx.renderer.capabilities.maxTextureSize;
  const touch = ctx.canvas?.ownerDocument?.defaultView?.matchMedia?.('(pointer: coarse)').matches;
  const initialTier = maxSize <= 2048 ? 'low' : touch || maxSize < 4096 ? 'medium' : 'high';
  const library = createMaterialLibrary({ ...options, quality: options.quality ?? initialTier });
  const activity = createMoistureResponse();
  const print = createBallPrint();
  let matchSurface: MeshStandardMaterial | undefined;
  const module = {
    ...library,
    get(kind: Surface, tint?: ColorRepresentation) {
      const material = library.get(kind, tint);
      if (!matchSurface && kind === 'ball' && tint === undefined && material.map) {
        matchSurface = material;
        print.bind(material);
      }
      return material;
    },
    input(_command: InputCommand, state: Snapshot) {
      if (matchSurface) print.sample(state);
    },
    event: activity.contact,
    frame(state: Snapshot) {
      if (matchSurface) print.sample(state);
      library.setMoisture(activity.sample(state.tick));
    },
    dispose() {
      if (byScene.get(ctx.scene) === module) byScene.delete(ctx.scene);
      library.dispose();
    },
  };
  byScene.set(ctx.scene, module);
  return module;
}

export { courtFinish, courtPalettes, tableCoating, type CourtPalette } from './court';
export { hairTangents } from './groom';

/** Shared paddle surfaces. Each face needs one UV island spanning the sheet.
 * The host retains ownership of geometry, grip orientation and edge tape. */
export function paddleFinish(library: MaterialLibrary) {
  return {
    wood: library.get('wood'),
    red: library.get('rubber'),
    black: library.get('rubber', 0x19171a),
  };
}
