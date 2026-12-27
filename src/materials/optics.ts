import { applyTailoring } from './textile';
import { combTwist } from './groom';
import { trackHead, portraitVertex } from './portrait';
import { ShaderChunk, type MeshStandardMaterial } from 'three';

// The customizations are local to the material. Never mutate Three's shared shader chunks.
// Keeping the standard GGX path preserves light attenuation, shadow maps and IBL.
export function applySkinDiffusion(material: MeshStandardMaterial, moisture: { value: number }) {
  const lambert = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );';
  const chunk = ShaderChunk.lights_physical_pars_fragment;
  if (!chunk.includes(lambert)) return;
  const modified = chunk.replace(lambert, /* glsl */ `
    // Average the clamped cosine over [-w,w] around each incidence.
    // The quadratic shoulder meets the lit and shaded slopes continuously.
    // Its integral adds w²/6 to Lambert's 1/2, so normalize each channel.
    // Art-directed RGB widths, with a longer shoulder for red.
    const vec3 width = vec3(0.65, 0.46, 0.245);
    float cosNL = dot(geometryNormal, directLight.direction);
    vec3 shoulder = max(width - abs(cosNL), 0.0);
    vec3 diffuseWrap = dotNL + shoulder * shoulder / (4.0 * width);
    #ifdef STUDIO_PROJECTED
      // Cartilage mixes in the reverse lobe. The shoulder is symmetric,
      // so f(-cosNL) = f(cosNL) - cosNL before normalization.
      diffuseWrap -= cosNL * max(0.0, faceZones.z) * vec3(0.18, 0.043, 0.018);
    #endif
    diffuseWrap /= 1.0 + width * width / 3.0;
    reflectedLight.directDiffuse += directLight.color * diffuseWrap * BRDF_Lambert(material.diffuseColor);
  `);
  material.customProgramCacheKey = () => 'studio.skin.diffusion.v4';
  material.onBeforeCompile = shader => {
    shader.uniforms.studioMoisture = moisture;
    shader.fragmentShader = 'uniform float studioMoisture;\n' + shader.fragmentShader
      .replace('#include <lights_physical_pars_fragment>', modified)
      .replace('#include <clearcoat_normal_fragment_begin>', /* glsl */ `
        #include <clearcoat_normal_fragment_begin>
        #ifdef USE_CLEARCOAT
          clearcoatNormal = normalize(mix(clearcoatNormal, normal, 0.58 * studioMoisture));
        #endif
      `)
      .replace('#include <lights_physical_fragment>', /* glsl */ `
        #include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          // Break up the film with the local roughness. Water at an
          // air interface has F0 = ((1.333 - 1) / (1.333 + 1))^2.
          float grain = smoothstep(0.46, 0.58, roughnessFactor);
          float spread = studioMoisture * (1.0 - 0.34 * grain);
          #ifdef STUDIO_PROJECTED
            // A slower, oblique lookup breaks up the continuous strip from
            // the overhead light bank. Reuse the same filtered relief field.
            if (studioMoisture > 0.0) {
              vec2 filmUV = (skinBindPosition.xy + skinBindPosition.z * vec2(-0.61, 0.37)) * 0.215;
              float coverage = texture2D(bumpMap, filmUV).g;
              float pool = smoothstep(0.82, 0.91, coverage);
              // The brow and nose retain a slightly more continuous film.
              // Reuse the filtered surface field. Reduce the diffuse term
              // locally as light is redirected by the wet outer layer.
              float retention = max(faceZones.x, 0.30 * faceZones.y) * studioMoisture;
              spread *= mix(0.28, 0.82, pool) + 0.15 * retention;
              material.diffuseColor *= 1.0 - 0.09 * retention * spread;
            }
          #endif
          // Spread reflected energy across the broad banks instead of
          // concentrating it into pinpoints on a turning face.
          material.clearcoat = mix(material.clearcoat, 0.56, spread);
          material.clearcoatF0 = mix(material.clearcoatF0, vec3(0.02037), spread);
          float filmRoughness = min(1.0, 0.235 + 0.055 * grain + geometryRoughness);
          material.clearcoatRoughness = mix(material.clearcoatRoughness, filmRoughness, spread);
        #endif
      `);
  };
}

export function applyBeadOptics(material: MeshStandardMaterial) {
  // Single-pass transparent approximation for small droplets. The centre transmits
  // the skin tone while glancing angles and reflected lamps lift coverage.
  material.transparent = true;
  material.opacity = 0.045;
  material.depthWrite = false;
  material.customProgramCacheKey = () => 'studio.sweat.fresnel.v1';
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
      float incidence = saturate(dot(normal, geometryViewDir));
      float rim = pow(1.0 - incidence, 5.0);
      float reflectedLamp = max3(totalSpecular);
      float glint = reflectedLamp / (reflectedLamp + 0.32);
      diffuseColor.a = mix(diffuseColor.a, 0.94, max(glint, rim));
      #include <opaque_fragment>
    `);
  };
}

export function applyFiberSheen(material: MeshStandardMaterial) {
  // Use the final diffuse input, including vertex paint and texture. A small
  // neutral component models the white light reflected by filament surfaces.
  material.customProgramCacheKey = () => 'studio.textile.sheen.v1';
  material.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', /* glsl */ `
      #include <lights_physical_fragment>
      #ifdef USE_SHEEN
        vec3 fiberTint = clamp(diffuseColor.rgb, vec3(0.0), vec3(1.0));
        material.sheenColor *= mix(fiberTint, vec3(1.0), 0.065);
      #endif
    `);
  };
}

// Project the packed relief onto three planes of the bind pose. Coordinates
// are captured before skinning so surface detail follows the athlete's joints.
// The triplanar blend avoids the seam and poles of a spherical unwrap.
export function applyProjectedSkin(material: MeshStandardMaterial) {
  const head = trackHead(material);
  const diffuse = material.onBeforeCompile;
  const varying = /* glsl */ `
    #define STUDIO_PROJECTED
    varying vec3 skinBindPosition;
    varying vec3 skinPlaneWeight;
    varying vec4 faceZones;
  `;
  material.customProgramCacheKey = () => 'studio.skin.projected.v15';
  material.onBeforeCompile = (shader, renderer) => {
    diffuse.call(material, shader, renderer);
    if (!material.bumpMap) return;
    shader.uniforms.headBind = { value: head };
    shader.vertexShader = varying + 'uniform vec4 headBind;\n' + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
      #include <begin_vertex>
      skinBindPosition = position * 28.0;
      ${portraitVertex}
      vec3 weights = normal * normal;
      skinPlaneWeight = weights * weights;
    `);
    shader.fragmentShader = varying + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', /* glsl */ `
        vec3 axisWeight = skinPlaneWeight / max(dot(skinPlaneWeight, vec3(1.0)), 0.0001);
        vec4 side = texture2D(bumpMap, skinBindPosition.zy);
        vec4 top = texture2D(bumpMap, skinBindPosition.xz);
        vec4 front = texture2D(bumpMap, skinBindPosition.xy);
        vec2 relief = side.rg * axisWeight.x + top.rg * axisWeight.y + front.rg * axisWeight.z;
        vec3 slope = vec3(0.0, side.a - 0.5, side.b - 0.5) * axisWeight.x
                   + vec3(top.b - 0.5, 0.0, top.a - 0.5) * axisWeight.y
                   + vec3(front.b - 0.5, front.a - 0.5, 0.0) * axisWeight.z;
        // The G field survives when the finer pore height mips away.
        // Vary dry roughness and the warm and cool reflectance together
        // to break up wide highlights in the broadcast contact shot.
        float variation = clamp(relief.g - 0.86, -0.08, 0.10);
        // The brow and nose carry the smoothest film. Let the cheekbone
        // pick up the overhead banks without polishing the whole face.
        float oil = 0.20 * faceZones.x + 0.09 * faceZones.y;
        float roughnessFactor = roughness * clamp(0.885 + 1.45 * variation - oil, 0.58, 1.06);
        // Preserve the rig's original resting colour. A sustained exchange
        // warms the cheeks gradually through the existing activity signal.
        float exertion = smoothstep(0.06, 0.88, studioMoisture);
        float warmth = faceZones.y * exertion * (0.88 + variation);
        diffuseColor.rgb *= 1.0 + vec3(0.048, -0.105, -0.076) * warmth;
        // Thin ear tissue absorbs more green than red even in gallery fill.
        diffuseColor.rgb *= 1.0 - vec3(0.0, 0.15, 0.105) * max(0.0, faceZones.z);
        // The lip vermilion has a softer microrelief and fine vertical
        // furrows. Smooth them away when a pixel covers the spacing.
        float period = fwidth(skinBindPosition.x) * 103.0;
        if (faceZones.w > 0.0) {
          float phase = skinBindPosition.x * 103.0 + 1.3 * sin(skinBindPosition.x * 35.0 + skinBindPosition.y * 7.0);
          float fold = pow(max(0.0, sin(phase)), 4.0) * (1.0 - smoothstep(1.1, 3.0, period));
          roughnessFactor *= 1.0 + faceZones.w * (-0.18 + 0.22 * fold);
          diffuseColor.rgb *= 1.0 - 0.13 * fold * faceZones.w;
        }
        // The relief bake lowers R by 0.42 and raises G by 0.08 inside
        // a pore. Remove that correlation from the coarser tone field so
        // an indentation cannot brighten its own floor. Longer wavelengths
        // see less fine contrast. Both signals average away in the mip chain.
        float poreHeight = relief.r - 0.47;
        float tone = variation + (0.08 / 0.42) * poreHeight;
        diffuseColor.rgb *= 1.0 + vec3(0.18, 0.25, 0.29) * poreHeight
                               + vec3(0.26, 0.76, 0.94) * tone;
      `)
      .replace('#include <aomap_fragment>', /* glsl */ `
        #include <aomap_fragment>
        // Restrict only the diffuse fill in the recessed facial areas.
        // Preserve the lit ear ridge and all direct highlights.
        reflectedLight.indirectDiffuse *= 1.0 - 0.38 * max(0.0, -faceZones.z);
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        vec3 screenX = dFdx(skinBindPosition);
        vec3 screenY = dFdy(skinBindPosition);
        vec2 gradient = vec2(dot(slope, screenX), dot(slope, screenY))
                      / max(vec2(length(screenX), length(screenY)), vec2(1e-7));
        normal = perturbNormalArb(-vViewPosition, normal, bumpScale * (1.0 - 0.55 * faceZones.w) * gradient, faceDirection);
      `);
  };
}

// The knitted albedo is stored in sRGB and averages ~0.82 after mip filtering.
// Preserve the artist's paint as the mean reflectance across quality tiers.
export function preserveTextilePaint(material: MeshStandardMaterial) {
  const shading = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.customProgramCacheKey = () => key + '/paint.v1';
  material.onBeforeCompile = (shader, renderer) => {
    shading.call(material, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', /* glsl */ `
      #include <color_fragment>
      #if defined(USE_MAP) && (defined(USE_COLOR) || defined(USE_COLOR_ALPHA))
        diffuseColor.rgb = min(vec3(1.0), diffuseColor.rgb * 1.215);
      #endif
    `);
  };
  applyTailoring(material);
}

// Preserve combed vertex tangents. On older meshes transport the bind-pose
// growth axis by the same bone matrix as the normal, then project onto each
// lock in view space. Fade anisotropy near the crown's singular direction.
export function applyHairFlow(material: MeshStandardMaterial, moisture: { value: number }, groomed = false) {
  const twist = { value: -214 / 173 };
  if (groomed) {
    // Character LODs reuse their bind geometry across rallies.
    const fits = new WeakMap<object, number>();
    material.onBeforeRender = (_renderer, _scene, _camera, geometry) => {
      let fit = fits.get(geometry);
      if (fit === undefined) {
        fit = combTwist(geometry);
        fits.set(geometry, fit);
      }
      twist.value = fit;
    };
  }
  const varying = 'varying vec3 hairAxis; varying vec3 hairBind;\n';
  material.customProgramCacheKey = () => groomed ? 'studio.hair.combed.v4' : 'studio.hair.flow.v6';
  material.onBeforeCompile = shader => {
    shader.vertexShader = /* glsl */ `
      #ifdef STUDIO_HAIR_GUIDES
        attribute vec2 hairGuide;
      #endif
    ` + varying + shader.vertexShader.replace('#include <skinnormal_vertex>', /* glsl */ `
      #include <skinnormal_vertex>
      #ifndef USE_TANGENT
      vec3 growth = vec3(0.0, 1.0, 0.0);
      #ifdef USE_SKINNING
        growth = mat3(skinMatrix) * growth;
      #endif
      hairAxis = normalMatrix * growth;
      #endif
      hairBind = position;
      #ifdef STUDIO_HAIR_GUIDES
        hairAxis = vec3(hairGuide, 0.);
      #endif
    `);
    shader.uniforms.studioMoisture = moisture;
    shader.uniforms.combTwist = twist;
    shader.fragmentShader = 'uniform float combTwist; uniform float studioMoisture;\n' + varying + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', /* glsl */ `
        #include <roughnessmap_fragment>
        // Follow the radial fall of the athlete groom in bind space.
        // Integer angular frequencies meet across the back of the head.
        #ifdef STUDIO_HAIR_GUIDES
          vec2 radial = hairAxis.xy;
          const float frequency = 239.0;
        #else
          vec2 radial = hairBind.xz;
          const float frequency = 173.0;
        #endif
        float radius2 = dot(radial, radial);
        float angle = radius2 > 1e-9 ? atan(radial.x, radial.y) : 0.0;
        // Guide angles already follow the local bend, including the part
        // and the reversing sweep. Keep the fitted twist on older meshes.
        float warp = 1.38 * sin(angle * 29.0 + hairBind.y * 43.0)
                   + 0.56 * sin(angle * 53.0 - hairBind.y * 113.0);
        #ifdef STUDIO_HAIR_GUIDES
          warp += 1.8 * sin(angle * 59.0 + 1.6 * sin(angle * 11.0 + hairBind.y * 91.0));
        #else
          warp -= hairBind.y * (173.0 * combTwist);
        #endif
        // Differentiate angle analytically across the atan branch cut.
        vec2 slope = vec2(radial.y, -radial.x) * (frequency / max(radius2, 1e-9));
        vec2 gradient = vec2(dot(slope, dFdx(radial)) + dFdx(warp),
                             dot(slope, dFdy(radial)) + dFdy(warp));
        float footprint = abs(gradient.x) + abs(gradient.y);
        float fade = 1.0 - smoothstep(0.85, 3.1, footprint);
        #ifndef FLAT_SHADED
          // A lock bends mostly across its width. Suppress fibres that
          // would cut across it, leaving a soft response on flatter areas.
          vec3 dx = dFdx(vNormal), dy = dFdy(vNormal);
          vec3 alongBend = dx * gradient.y - dy * gradient.x;
          float bend = dot(dx,dx) + dot(dy,dy);
          float crosswise = dot(alongBend,alongBend) / max(bend * dot(gradient,gradient), 1e-8);
          fade *= 1.0 - smoothstep(0.03, 0.48, crosswise) * smoothstep(0.0008, 0.005, bend);
        #endif
        // Character paint blends stubble into the temple. Let that
        // transition carry shorter, sparser fibres. Do not apply this to
        // the continuous unpainted or UV-mapped hair materials.
        #if defined(USE_TANGENT) && defined(USE_COLOR)
          float stubble = smoothstep(0.075, 0.16, diffuseColor.r);
          fade *= 1.0 - 0.88 * stubble;
        #endif
        #ifdef STUDIO_HAIR_GUIDES
          // No fibre direction on the welded tips, crown pole or brows.
          fade *= smoothstep(0.04, 0.81, radius2);
        #endif
        float phase = angle * frequency + warp;
        float fine = sin(phase * 2.0 + sin(angle * 67.0 + hairBind.y * 95.0));
        float resolved = 1.0 - smoothstep(0.45, 1.35, footprint);
        float fiber = mix(sin(phase), fine, 0.29 * resolved) * fade;
        #if defined(STUDIO_HAIR_GUIDES) && defined(USE_TANGENT) && defined(USE_COLOR)
          // Break the regular spacing of adjacent bundles and cut a
          // short grain into the clipped temple below the longer strands.
          float scatter = sin(angle * 131.0 + 2.8 * sin(angle * 21.0 + hairBind.y * 33.0));
          fiber *= 1.0 + 0.45 * scatter;
          // Scatter short hairs in bind space. Limit the contribution
          // to resolved cells and keep the mean reflectance at distance.
          vec3 cell = hairBind * vec3(1120.0, 670.0, 1120.0);
          float detail = 1.0 - smoothstep(0.55, 1.1, length(fwidth(cell)));
          vec3 seed = fract(floor(cell) * vec3(0.217, 0.131, 0.379));
          seed += dot(seed, seed.yzx + 15.7);
          float grain = fract((seed.x + seed.z) * seed.y) - 0.5;
          float shortHair = stubble * (1.0 - smoothstep(0.32, 0.56, diffuseColor.r));
          float tips = 0.18 * sin(phase) * (1.0 - smoothstep(0.9, 2.7, footprint));
          diffuseColor.rgb *= 1.0 + (0.68 * detail * grain + tips) * shortHair * smoothstep(0.0, 0.9, radius2);
        #endif
        // Wet locks absorb more light and their smoother boundaries
        // concentrate the specular reflection into narrower bands.
        float damp = studioMoisture * studioMoisture;
        if (studioMoisture > 0.0) {
          // Coarser groups of adjacent locks retain different amounts of
          // water. Fade to mean coverage on the crown and distant players.
          float bundle = 0.19 * sin(7.0 * angle + hairBind.y * 9.0)
                       + 0.13 * sin(19.0 * angle - hairBind.y * 27.0);
          float visible = smoothstep(0.0001, 0.0016, dot(hairBind.xz, hairBind.xz))
                        * (1.0 - smoothstep(8.0, 25.0, footprint));
          damp *= 0.60 + visible * bundle;
          #if defined(STUDIO_HAIR_GUIDES) && defined(USE_TANGENT) && defined(USE_COLOR)
            damp *= 1.0 - 0.5 * stubble;
          #endif
        }
        roughnessFactor *= (1.0 - 0.11 * fiber) * (1.0 - 0.22 * damp);
        diffuseColor.rgb *= (1.0 + 0.145 * fiber) * (1.0 - 0.29 * damp);
      `)
      .replace('#include <normal_fragment_begin>', /* glsl */ `
        #include <normal_fragment_begin>
        #if defined(STUDIO_HAIR_GUIDES) && defined(USE_ANISOTROPY) && defined(USE_TANGENT)
          // A small cross-fibre tilt breaks up broad reflections. Its
          // footprint vanishes on distant players and foreshortened tips.
          normal = normalize(normal + 0.17 * fiber * tbn[1]);
          tbn[0] = normalize(tbn[0] - dot(tbn[0], normal) * normal);
          tbn[1] = cross(normal, tbn[0]);
          tbn[2] = normal;
        #endif
        #if defined(USE_ANISOTROPY) && !defined(USE_TANGENT)
          vec3 axis = hairAxis * inversesqrt(max(dot(hairAxis, hairAxis), 1e-8));
          vec3 along = axis - normal * dot(axis, normal);
          float projected = dot(along, along);
          if (projected < 0.0001) {
            vec3 fallback = abs(normal.z) < 0.8 ? vec3(0.,0.,1.) : vec3(1.,0.,0.);
            along = fallback - normal * dot(fallback, normal);
          }
          tbn[0] = normalize(along);
          tbn[1] = cross(normal, tbn[0]);
        #endif
      `)
      .replace('#include <lights_physical_fragment>', /* glsl */ `
        #include <lights_physical_fragment>
        #if defined(USE_ANISOTROPY) && !defined(USE_TANGENT)
          material.anisotropy *= smoothstep(0.0, 0.16, projected);
          material.alphaT = mix(pow2(material.roughness), 1.0, pow2(material.anisotropy));
        #endif
      `);
  };
}

// On the compact paths the character skips comb generation. Match
// average absorption on the vertex paint without another fragment path.
export function applyCompactHair(material: MeshStandardMaterial, moisture: { value: number }) {
  material.customProgramCacheKey = () => 'studio.hair.compact.v1';
  material.onBeforeCompile = shader => {
    shader.uniforms.studioMoisture = moisture;
    shader.vertexShader = 'uniform float studioMoisture;\n' + shader.vertexShader
      .replace('#include <color_vertex>', /* glsl */ `
        #include <color_vertex>
        #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          float stubble = smoothstep(0.075, 0.16, vColor.r);
          float damp = studioMoisture * studioMoisture;
          vColor.rgb *= 1.0 - 0.174 * damp * (1.0 - 0.5 * stubble);
        #endif
      `);
  };
}
