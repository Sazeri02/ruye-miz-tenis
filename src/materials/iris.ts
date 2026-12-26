import { Matrix4, SkinnedMesh, Vector3, type MeshStandardMaterial, type Skeleton } from 'three';

// The gaze rig moves iris geometry separately from the lids. Use its two
// bind-pose joints as landmarks. Never edit skeletons or artist geometry.
// z carries the joint index, with -1 for a missing or unsupported rig.
export function trackIrises(material: MeshStandardMaterial) {
  const left = new Vector3(0, 0, -1);
  const right = left.clone();
  const transform = new Matrix4();
  let previous: Skeleton | undefined;
  material.onBeforeRender = (_renderer, _scene, _camera, _geometry, object) => {
    const mesh = object instanceof SkinnedMesh ? object : undefined;
    const skeleton = mesh?.skeleton;
    if (previous === skeleton) return;
    previous = skeleton;
    left.z = right.z = -1;
    if (!mesh || !skeleton) return;
    const toLocal = transform.copy(mesh.bindMatrix).invert();
    for (const [index, bone] of skeleton.bones.entries()) {
      const target = bone.name === 'leftIris' ? left : bone.name === 'rightIris' ? right : undefined;
      const inverse = skeleton.boneInverses[index];
      if (!target || !inverse) continue;
      target.setFromMatrixPosition(inverse.clone().invert()).applyMatrix4(toLocal);
      target.z = index;
    }
  };
  return { left, right };
}

// The skinned eye is vertex-painted with no UV coordinates. Its outward
// normal in bind space follows the curvature of the exposed sclera and
// remains independent of the current head turn.
export function applyPaintedEye(material: MeshStandardMaterial, fine: boolean) {
  // Distant and mobile eyes already have iris pigment in vertex colours.
  // Shade the lids at vertices and skip the per-fragment angular field.
  if (!fine) {
    material.customProgramCacheKey = () => 'studio.eye.compact.v1';
    material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', /* glsl */ `
        #include <color_vertex>
        #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA)
          float upper = smoothstep(0.035, 0.285, normal.y);
          float lower = smoothstep(0.115, 0.28, -normal.y);
          float glint = smoothstep(0.66, 0.78, vColor.g);
          float iris = smoothstep(0.009, 0.035, vColor.r) * (1.0 - smoothstep(0.18, 0.33, vColor.r));
          vColor.rgb *= (1.0 - (0.42 * upper + 0.15 * lower) * (1.0 - glint)) * (1.0 + 0.20 * iris);
        #endif
      `);
    };
    return;
  }
  const varying = 'varying float lidSlope; varying vec3 irisPoint;\n';
  const { left, right } = trackIrises(material);
  material.customProgramCacheKey = () => 'studio.eye.painted.v5';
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
      #endif
    `);
  };
}
