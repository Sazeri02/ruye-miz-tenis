import { ShaderChunk } from 'three';

// Blend incident directions across a small window at the terminator. Light
// which passes through the first wall may scatter again inside the hollow
// shell. This is an area-averaged approximation, with no extra scene pass.
export const shellSpread = 0.32;
export const shellReturn = 0.075;

export function shellLighting() {
  const chunk = ShaderChunk.lights_physical_pars_fragment;
  const lambert = 'reflectedLight.directDiffuse += irradiance * BRDF_Lambert( material.diffuseColor );';
  if (!chunk.includes(lambert)) return chunk;
  return chunk.replace(lambert, /* glsl */ `
    const float spread = ${shellSpread};
    float mu = dot(geometryNormal, directLight.direction);
    float t = clamp(mu + spread, 0.0, 2.0 * spread);
    float broad = t * t / (4.0 * spread) + max(0.0, mu - spread);
    // Integrated over mu from -1 to 1 the quadratic adds spread²/6
    // to the Lambert cosine integral of 1/2. Return only that budget.
    broad /= 1.0 + spread * spread / 3.0;
    float cavity = mix(broad, 0.25, ${shellReturn});
    reflectedLight.directDiffuse += directLight.color * cavity * BRDF_Lambert(material.diffuseColor);
  `);
}
