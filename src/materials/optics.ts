import { trackIrises } from './iris';
import { ShaderChunk, type MeshStandardMaterial } from 'three';

// The customizations are local to the material. Never mutate Three's shared shader chunks.
// Keeping the standard GGX path preserves light attenuation, shadow maps and IBL.
export function applySkinDiffusion(material: MeshStandardMaterial, moisture: { value: number }) {
  const lambert = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );';
  const chunk = ShaderChunk.lights_physical_pars_fragment;
  if (!chunk.includes(lambert)) return;
  // Integrating max(0, n.l + w) / (1+w)^2 over n.l from -1 to 1
  // gives the same 1/2 as ordinary Lambert. Red travels farther than blue.
  const modified = chunk.replace(lambert, /* glsl */ `
    vec3 wrapWidth = vec3(0.34, 0.155, 0.085);
    vec3 widthScale = vec3(1.0) + wrapWidth;
    float cosNL = dot(geometryNormal, directLight.direction);
    vec3 diffuseWrap = max(vec3(0.0), cosNL + wrapWidth) / (widthScale * widthScale);
    vec3 scatteredLight = directLight.color * mix(vec3(dotNL), diffuseWrap, 0.53);
    reflectedLight.directDiffuse += scatteredLight * BRDF_Lambert(material.diffuseColor);
  `);
  material.customProgramCacheKey = () => 'studio.skin.diffusion.v3';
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
              spread *= mix(0.28, 0.82, smoothstep(0.82, 0.91, coverage));
            }
          #endif
          material.clearcoat = mix(material.clearcoat, 0.46, spread);
          material.clearcoatF0 = mix(material.clearcoatF0, vec3(0.02037), spread);
          float filmRoughness = min(1.0, 0.205 + 0.055 * grain + geometryRoughness);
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
  const diffuse = material.onBeforeCompile;
  const varying = /* glsl */ `
    varying vec3 skinBindPosition;
    varying vec3 skinPlaneWeight;
  `;
  material.customProgramCacheKey = () => 'studio.skin.projected.v6';
  material.onBeforeCompile = (shader, renderer) => {
    diffuse.call(material, shader, renderer);
    if (!material.bumpMap) return;
    shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
      #include <begin_vertex>
      skinBindPosition = position * 28.0;
      vec3 weights = normal * normal;
      skinPlaneWeight = weights * weights;
    `);
    shader.fragmentShader = '#define STUDIO_PROJECTED\n' + varying + shader.fragmentShader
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
        float roughnessFactor = roughness * (0.92 + variation);
        float poreHeight = relief.r - 0.5;
        diffuseColor.rgb *= vec3(1.0 + 0.14 * poreHeight) +
                            vec3(0.15, 0.56, 0.72) * variation;
      `)
      .replace('#include <normal_fragment_maps>', /* glsl */ `
        vec3 screenX = dFdx(skinBindPosition);
        vec3 screenY = dFdy(skinBindPosition);
        vec2 gradient = vec2(dot(slope, screenX), dot(slope, screenY))
                      / max(vec2(length(screenX), length(screenY)), vec2(1e-7));
        normal = perturbNormalArb(-vViewPosition, normal, bumpScale * gradient, faceDirection);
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
}

// The UV-free athlete groom has no vertex tangents. Transport the bind-pose
// growth axis by the same bone matrix as the normal, then project onto each
// lock in view space. Fade anisotropy near the crown's singular direction.
export function applyHairFlow(material: MeshStandardMaterial, moisture: { value: number }) {
  const varying = 'varying vec3 hairAxis; varying vec3 hairBind;\n';
  material.customProgramCacheKey = () => 'studio.hair.flow.v5';
  material.onBeforeCompile = shader => {
    shader.vertexShader = varying + shader.vertexShader.replace('#include <skinnormal_vertex>', /* glsl */ `
      #include <skinnormal_vertex>
      vec3 growth = vec3(0.0, 1.0, 0.0);
      #ifdef USE_SKINNING
        growth = mat3(skinMatrix) * growth;
      #endif
      hairAxis = normalMatrix * growth;
      hairBind = position;
    `);
    shader.uniforms.studioMoisture = moisture;
    shader.fragmentShader = 'uniform float studioMoisture;\n' + varying + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', /* glsl */ `
        #include <roughnessmap_fragment>
        // Follow the radial fall of the athlete groom in bind space.
        // Integer angular frequencies meet across the back of the head.
        vec2 radial = hairBind.xz;
        float radius2 = dot(radial, radial);
        float angle = radius2 > 1e-9 ? atan(radial.x, radial.y) : 0.0;
        float warp = hairBind.y * 214.0 + 1.38 * sin(angle * 29.0 + hairBind.y * 43.0)
                   + 0.56 * sin(angle * 53.0 - hairBind.y * 113.0);
        // Differentiate angle analytically across the atan branch cut.
        vec2 slope = vec2(radial.y, -radial.x) * (173.0 / max(radius2, 1e-9));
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
        float fiber = sin(angle * 173.0 + warp) * fade;
        // Wet locks absorb more light and their smoother boundaries
        // concentrate the specular reflection into narrower bands.
        float damp = studioMoisture * studioMoisture;
        if (studioMoisture > 0.0) {
          // Coarser groups of adjacent locks retain different amounts of
          // water. Fade to mean coverage on the crown and distant players.
          float bundle = 0.19 * sin(7.0 * angle + hairBind.y * 9.0)
                       + 0.13 * sin(19.0 * angle - hairBind.y * 27.0);
          float visible = smoothstep(0.0001, 0.0016, radius2)
                        * (1.0 - smoothstep(8.0, 25.0, footprint));
          damp *= 0.60 + visible * bundle;
        }
        roughnessFactor *= (1.0 - 0.11 * fiber) * (1.0 - 0.22 * damp);
        diffuseColor.rgb *= (1.0 + 0.145 * fiber) * (1.0 - 0.29 * damp);
      `)
      .replace('#include <normal_fragment_begin>', /* glsl */ `
        #include <normal_fragment_begin>
        #ifdef USE_ANISOTROPY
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
        #ifdef USE_ANISOTROPY
          material.anisotropy *= smoothstep(0.0, 0.16, projected);
          material.alphaT = mix(pow2(material.roughness), 1.0, pow2(material.anisotropy));
        #endif
      `);
  };
}

// The skinned eye is vertex-painted with no UV coordinates. Its outward
// normal in bind space follows the curvature of the exposed sclera and
// remains independent of the current head turn.
export function applyPaintedEye(material: MeshStandardMaterial) {
  const varying = 'varying float lidSlope; varying vec3 irisPoint;\n';
  const { left, right } = trackIrises(material);
  material.customProgramCacheKey = () => 'studio.eye.painted.v4';
  material.onBeforeCompile = shader => {
    shader.uniforms.leftIris = { value: left };
    shader.uniforms.rightIris = { value: right };
    shader.vertexShader = varying + 'uniform vec3 leftIris, rightIris;\n' + shader.vertexShader.replace('#include <begin_vertex>', /* glsl */ `
      #include <begin_vertex>
      lidSlope = normal.y;
      irisPoint = vec3(0.0);
      #ifdef USE_SKINNING
        vec3 joint = skinIndex.x == leftIris.z ? leftIris : rightIris;
        if (skinIndex.x == joint.z && skinWeight.x > 0.5) {
          // Semi-axes of the modelled iris patch in metres.
          irisPoint = vec3((position.xy - joint.xy) / vec2(0.00525, 0.0044), 1.0);
        }
      #endif
    `);
    shader.fragmentShader = varying + shader.fragmentShader.replace('#include <color_fragment>', /* glsl */ `
      #include <color_fragment>
      float upperLid = smoothstep(0.035, 0.285, lidSlope);
      float lowerLid = smoothstep(0.115, 0.28, -lidSlope);
      // The character's small, pale glint mesh follows the iris joint.
      // Keep its reflection out of the diffuse shadow and iris pigment.
      float glint = irisPoint.z * smoothstep(0.66, 0.78, diffuseColor.g);
      diffuseColor.rgb *= 1.0 - (0.42 * upperLid + 0.15 * lowerLid) * (1.0 - glint);
      float radius = length(irisPoint.xy);
      float theta = radius > 0.001 ? atan(irisPoint.y, irisPoint.x) : 0.0;
      float mask = smoothstep(0.39, 0.48, radius) * (1.0 - smoothstep(0.8, 1.0, radius));
      // A radial derivative misses foreshortening along the other axis.
      // Filter each angular band before it reaches half the sampling rate.
      vec2 tangent = vec2(-irisPoint.y, irisPoint.x) / max(radius * radius, 0.01);
      vec2 span = vec2(dot(tangent, dFdx(irisPoint.xy)), dot(tangent, dFdy(irisPoint.xy)));
      float footprint = abs(span.x) + abs(span.y);
      vec3 visible = 1.0 - smoothstep(vec3(0.95), vec3(PI), footprint * vec3(11.0, 22.0, 39.0));
      float angle = theta + 0.032 * sin(8.0 * theta - 6.0 * radius);
      float pigment = dot(visible, vec3(
        0.13 * sin(11.0 * angle + sin(5.0 * theta + 9.0 * radius)),
        0.18 * sin(22.0 * angle + 2.0 * sin(theta * 4.0 + radius * 3.0)),
        0.14 * sin(39.0 * theta - radius * 8.0)));
      diffuseColor.rgb *= 1.0 + mask * (0.26 + pigment) * (1.0 - glint);
    `).replace('#include <clearcoat_normal_fragment_begin>', /* glsl */ `
      #include <clearcoat_normal_fragment_begin>
      #ifdef USE_CLEARCOAT
        // A shallow corneal cap in metres perturbs the reflected lamp
        // direction without moving the silhouette or the iris pigment.
        float cap = max(0.0, 1.0 - dot(irisPoint.xy, irisPoint.xy));
        float lift = 0.00068 * cap * cap * irisPoint.z;
        vec3 tx = dFdx(-vViewPosition), ty = dFdy(-vViewPosition);
        vec3 x = cross(ty, clearcoatNormal);
        vec3 y = cross(clearcoatNormal, tx);
        float area = dot(tx, x);
        vec3 tilt = (dFdx(lift) * x + dFdy(lift) * y) * sign(area);
        vec3 capNormal = normalize(clearcoatNormal - tilt / max(abs(area), 1e-12));
        clearcoatNormal = normalize(mix(capNormal, clearcoatNormal, glint));
      #endif
    `).replace('#include <lights_physical_fragment>', /* glsl */ `
      #include <lights_physical_fragment>
      #ifdef USE_CLEARCOAT
        material.clearcoatF0 = vec3(0.02037);
        material.clearcoat = 1.0;
      #endif
    `);
  };
}
