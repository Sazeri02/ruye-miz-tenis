import { RepeatWrapping, SkinnedMesh, Vector4, type BufferGeometry, type MeshStandardMaterial, type Vector2 } from 'three';

// fitKnit in src/cloth gives each closed island an integral number of 42 mm
// tiles. Measure its landmarks once, before the cloth moves. Distances in the
// shader stay attached to the cut even as the posed triangles stretch.
const tile = 42;
const plain = Array.from({ length: 3 }, () => new Vector4(0, 0, 0, 0));

/** Each record holds the exclusive end vertex and three distances in mm.
 * For the body these are circumference, binding and yoke. For sleeves
 * they are the outer column, cuff and circumference. For legs they are
 * the two side borders with the cuff between them. */
function garmentPanels(geometry: BufferGeometry, shorts: boolean, repeat: Vector2) {
  const { uv, position, color } = geometry.attributes;
  if (!geometry.index || !uv || !position || !color || uv.count !== position.count ||
      color.count !== uv.count || uv.itemSize !== 2) return;
  let stride = 1;
  while (stride < uv.count && uv.getY(stride) === 0) stride++;
  if (stride !== 25 && stride !== 17) return;
  // Match both studio cuts, including the per-wedge sleeve cap vertices.
  const body = (shorts ? 6 : 27) * stride;
  const limb = (shorts ? 12 : 14) * stride + (shorts ? 0 : stride - 1);
  if (uv.count !== body + 2 * limb) return;
  const x = (i: number) => uv.getX(i) * repeat.x * tile;
  const y = (i: number) => uv.getY(i) * repeat.y * tile;
  for (const start of [0, body, body + limb]) {
    const turns = x(start + stride - 1) / tile;
    if (x(start) !== 0 || y(start) !== 0 || !(turns >= 1 && Number.isFinite(turns)) ||
        Math.abs(turns - Math.round(turns)) > 1e-4) return;
  }
  // Reject unit UVs and unrelated layouts instead of stitching their decals.
  const edge = y((shorts ? 4 : 20) * stride);
  const yoke = y((shorts ? 3 : 14) * stride);
  if (!(edge > yoke && Math.abs(edge - (shorts ? 170 : 608)) < 45)) return;
  const rings = [new Vector4(body, x(stride - 1), edge, yoke)];
  for (const start of [body, body + limb]) {
    const row = start + 4 * stride;
    const binding = y(row);
    if (!(binding > 18 && binding < 31)) return;
    const outer = row + (start === body ? 1 : 3) * (stride - 1) / 4;
    if (!shorts) {
      rings.push(new Vector4(start + limb, x(outer), binding, x(start + stride - 1)));
      continue;
    }
    // Follow the painted side gusset on the first ring above the piping.
    // Its border falls between columns and changes with the character LOD.
    const border = (step: number) => {
      let i = outer;
      while (i > row && i < row + stride - 1 &&
             color.getX(i) === color.getX(outer) && color.getY(i) === color.getY(outer) &&
             color.getZ(i) === color.getZ(outer)) i += step;
      return i === row || i === row + stride - 1 ? 0 : (x(i) + x(i - step)) * 0.5;
    };
    const front = border(-1), back = border(1);
    if (!(front > 0 && front < x(outer) && back > x(outer))) return;
    rings.push(new Vector4(start + limb, front, binding, back));
  }
  return rings;
}

const panelVertex = /* glsl */ `
  #include <uv_vertex>
  vTextilePanel = vec4(0.0);
  #if defined(USE_MAP) && defined(USE_SKINNING)
    float vertex = float(gl_VertexID);
    vec4 panel = vertex < studioPanels[0].x ? studioPanels[0]
               : vertex < studioPanels[1].x ? studioPanels[1] : studioPanels[2];
    vTextilePanel = vec4(panel.yzw, float(vertex < studioPanels[0].x));
  #endif
`;

const stitches = /* glsl */ `
  varying vec4 vTextilePanel;
  uniform bool studioShorts;

  // Rib height and slope share a phase. Remove contrast before a pixel
  // spans half a period, including on the grazing side of the collar.
  vec2 studioRib(float along, float pixel, float period) {
    if (pixel >= period * 0.5) return vec2(0.0);
    float coverage = 1.0 - smoothstep(0.2, 0.5, pixel / period);
    float phase = 6.2831853 * along / period;
    return coverage * vec2(cos(phase), -sin(phase));
  }

  // Rounded cross section, with its analytic slope. Broaden subpixel
  // stitches while conserving area and attenuate their normal response.
  vec2 studioCord(float distanceMm, float radius, float pixel) {
    float width = sqrt(radius * radius + 0.36 * pixel * pixel);
    float x = clamp(distanceMm / width, -1.0, 1.0);
    float shape = 1.0 - x * x;
    return (radius / width) * shape * vec2(shape, -4.0 * x / width);
  }

  // Two rows of thread on the shoulders of a pressed seam. Return the
  // local diffuse adjustment, roughness adjustment and crosswise slope.
  vec3 studioSeam(float d, float along, float pixel, float alongPixel) {
    if (abs(d) > 9.5 + pixel) return vec3(0.0);
    // Small changes in feed gather the cloth next to the stitch line.
    // Seven stitches per repeat, even on the narrower collar return.
    float pull = sin(along * (6.2831853 / 21.0)) * (1.0 - smoothstep(3.0, 6.0, alongPixel));
    d += 0.24 * pull;
    vec2 pucker = studioCord(abs(d) - 4.5, 4.5, pixel) * pull;
    vec2 channel = studioCord(d, 1.65, pixel);
    float hem = abs(d) - 2.15;
    vec2 roll = studioCord(hem, 1.9, pixel);
    vec2 thread = studioCord(hem, 0.58, pixel);
    float visible = 1.0 - smoothstep(0.6, 1.5, alongPixel);
    float stitch = 0.69 + 0.31 * visible * cos(along * (6.2831853 / 3.0) + 0.3 * pull);
    thread *= stitch;
    return vec3(-0.31 * channel.x + 0.24 * thread.x + 0.035 * pucker.x,
                 0.08 * channel.x - 0.16 * thread.x,
                -0.24 * channel.y + sign(d) * (0.19 * roll.y + 0.11 * thread.y + 0.27 * pucker.y));
  }
`;

const finish = /* glsl */ `
  #include <roughnessmap_fragment>
  #if defined(USE_MAP) && defined(USE_ROUGHNESSMAP)
    vec2 clothMm = vMapUv * ${tile}.0;
    vec2 clothDx = dFdx(clothMm), clothDy = dFdy(clothMm);
    vec2 pixelMm = abs(clothDx) + abs(clothDy);
    vec2 clothSlope = vec2(0.0);
    if (vTextilePanel.x > 0.0) {
      bool body = vTextilePanel.w > 0.5;
      bool shorts = studioShorts;
      float edge = clothMm.y - vTextilePanel.y;
      // Keep the seam on the cloth side of the piping. The neckline
      // closes around half the torso span, so halve its stitch count.
      float scaleU = body && !shorts ? 0.5 : 1.0;
      float seam = body ? edge + 1.5 : edge - 6.0;
      vec3 sewing = studioSeam(seam, clothMm.x * scaleU, pixelMm.y, pixelMm.x * scaleU);
      if (body && !shorts) {
        sewing += studioSeam(clothMm.y - 10.0, clothMm.x, pixelMm.y, pixelMm.x);
        sewing += 0.72 * studioSeam(clothMm.y - vTextilePanel.z + 5.2, clothMm.x, pixelMm.y, pixelMm.x);
      }
      clothSlope.y = sewing.z;
      if (shorts) {
        // The exposed yarn jogs at the crossings, breaking up parallel
        // highlights. Twenty repeats close the diagonal at the UV split.
        float stagger = 1.8 * (roughnessFactor - 0.89 * roughness);
        float across = abs(clothDx.x - clothDx.y) + abs(clothDy.x - clothDy.y);
        vec2 twill = studioRib(clothMm.x - clothMm.y + stagger, across, 2.1);
        #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuse * vColor.rgb, 0.55);
        #endif
        roughnessFactor = mix(roughnessFactor, roughness * 0.94, 0.72);
        sewing.xy += vec2(0.058, -0.054) * twill.x;
        clothSlope += vec2(0.045, -0.045) * twill.y;
        if (!body) {
          float side = clothMm.x < 0.5 * (vTextilePanel.x + vTextilePanel.z)
            ? vTextilePanel.x : vTextilePanel.z;
          float lengthMask = smoothstep(0.0, 6.0, edge) * (1.0 - smoothstep(190.0, 231.0, edge));
          vec3 join = lengthMask * studioSeam(clothMm.x - side, clothMm.y, pixelMm.x, pixelMm.y);
          sewing.xy += join.xy;
          clothSlope.x += join.z;
        }
      } else {
        float band = body ? smoothstep(-0.8, 1.5, edge) * (1.0 - smoothstep(21.0, 28.0, edge))
                          : smoothstep(-12.0, -8.0, edge) * (1.0 - smoothstep(3.0, 6.0, edge));
        vec2 rib = band * studioRib(clothMm.x * scaleU, pixelMm.x * scaleU, 2.625);
        sewing.x += 0.14 * rib.x - 0.05 * band;
        sewing.y += 0.035 * band - 0.068 * rib.x;
        clothSlope.x += 0.17 * rib.y;
        if (body) {
          // Fold under the inner edge, meeting at the centred front V.
          vec2 turn = studioCord(edge - 8.0, 1.1, pixelMm.y);
          float front = clothMm.x - vTextilePanel.x * 0.5;
          float fold = (abs(front) - vTextilePanel.x * 0.5) * scaleU;
          vec2 join = band * studioCord(fold, 1.2, pixelMm.x * scaleU);
          sewing.x -= 0.22 * turn.x + 0.32 * join.x;
          clothSlope.y -= 0.22 * turn.y;
          clothSlope.x -= 0.21 * join.y * sign(front);
        } else {
          // The curved sleeve seam dips towards the armpit on both arms.
          float rate = 6.2831853 / vTextilePanel.z;
          float angle = rate * (clothMm.x - vTextilePanel.x);
          vec2 crossSeam = vec2(58.0 * rate * sin(angle), 1.0);
          float arc = edge - 121.0 - 58.0 * cos(angle);
          float span = abs(dot(crossSeam, clothDx)) + abs(dot(crossSeam, clothDy));
          vec3 join = studioSeam(arc, clothMm.x, span, pixelMm.x);
          sewing.xy += join.xy;
          clothSlope += crossSeam * join.z;
        }
      }
      diffuseColor.rgb = min(vec3(1.0), diffuseColor.rgb * (1.0 + sewing.x));
      roughnessFactor = clamp(roughnessFactor + sewing.y, 0.0, 1.0);
    }
  #endif
`;

const normals = /* glsl */ `
  #if defined(USE_MAP) && defined(USE_ROUGHNESSMAP) && defined(USE_BUMPMAP) && !defined(USE_NORMALMAP)
    vec2 gradient = vec2(dot(clothSlope, clothDx), dot(clothSlope, clothDy))
                  / max(vec2(length(clothDx), length(clothDy)), vec2(1e-6));
    normal = perturbNormalArb(-vViewPosition, normal, dHdxy_fwd() * (studioShorts ? 0.46 : 1.0) + gradient, faceDirection);
  #else
    #include <normal_fragment_maps>
  #endif
`;

export function applyTailoring(material: MeshStandardMaterial) {
  const cache = new WeakMap<BufferGeometry, Vector4[]>();
  // The fit is measured in the original texture space. A later change to
  // that space must not leave a cached collar halfway down the shirt.
  const repeat = material.map?.repeat.clone();
  const panels = { value: plain };
  const shorts = { value: false };
  material.onBeforeRender = (_renderer, _scene, _camera, geometry, object) => {
    panels.value = plain;
    shorts.value = false;
    const { map } = material;
    if (!(object instanceof SkinnedMesh) || map?.name !== 'textile/albedo' ||
        !repeat?.equals(map.repeat) || map.wrapS !== RepeatWrapping || map.wrapT !== RepeatWrapping ||
        !map.matrixAutoUpdate || map.channel !== 0 || map.rotation || map.offset.x || map.offset.y) return;
    const kind = object.userData.cloth;
    if (object.name !== kind || (kind !== 'jersey' && kind !== 'shorts')) return;
    let cut = cache.get(geometry);
    if (!cut) {
      cut = garmentPanels(geometry, kind === 'shorts', map.repeat) ?? plain;
      cache.set(geometry, cut);
    }
    panels.value = cut;
    shorts.value = cut !== plain && kind === 'shorts';
  };
  const shade = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '/sewn.v1';
  material.onBeforeCompile = (shader, renderer) => {
    shade.call(material, shader, renderer);
    if (!shader.vertexShader?.includes('#include <uv_vertex>')) return;
    shader.uniforms.studioPanels = panels;
    shader.uniforms.studioShorts = shorts;
    shader.vertexShader = /* glsl */ `
      uniform vec4 studioPanels[3];
      varying vec4 vTextilePanel;
    ` + shader.vertexShader.replace('#include <uv_vertex>', panelVertex);
    shader.fragmentShader = stitches + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', finish)
      .replace('#include <normal_fragment_maps>', normals);
  };
}
