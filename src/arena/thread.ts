import { MeshStandardMaterial, Vector4 } from 'three'

// The original round yarn still determines shading and depth. Spread only
// its raster footprint across the projected normal to each strand.
export function netYarn() {
  const viewport = new Vector4()
  const material = new MeshStandardMaterial({ roughness: 0.95, transparent: true, depthWrite: false })
  material.name = 'arena/net-yarn'
  material.onBeforeRender = (renderer) => {
    renderer.getCurrentViewport(viewport)
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.yarnViewport = { value: viewport }
    const varyings = 'uniform vec4 yarnViewport;\nvarying vec4 vYarn;\n'
    shader.vertexShader =
      varyings +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        `
        #include <project_vertex>
        mat4 strand = modelViewMatrix * instanceMatrix;
        vec4 centre = projectionMatrix * (strand * vec4(0.0, position.y, 0.0, 1.0));
        vec4 axis = projectionMatrix * strand[1];
        vec2 tangent = (axis.xy * centre.w - centre.xy * axis.w) * yarnViewport.zw;
        vec2 across = vec2(-tangent.y, tangent.x) / max(length(tangent), 1e-6);
        // The normal and the signed distance of the axis from the
        // viewport centre are constant along a projected cylinder.
        float depth = max(0.001, centre.w);
        vec2 mid = centre.xy / depth;
        float diameter = 0.5 * yarnViewport.w * projectionMatrix[1][1] * length(strand[0].xyz);
        vYarn = vec4(across, dot(across, 0.5 * mid * yarnViewport.zw), diameter);
        // Widen the hull in screen space. The inscribed pentagon covers
        // a radius of at least 1.5 pixels at the minimum raster width.
        float pixels = diameter / depth;
        float footprint = max(3.8, pixels + 1.8);
        vec2 radial = (gl_Position.xy - mid * gl_Position.w) * yarnViewport.zw;
        gl_Position.xy += across * dot(across, radial) * (footprint / max(pixels, 1e-5) - 1.0) / yarnViewport.zw;
      `,
      )
    shader.fragmentShader =
      varyings +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        vec2 pixel = gl_FragCoord.xy - yarnViewport.xy - 0.5 * yarnViewport.zw;
        float d = abs(dot(pixel, vYarn.xy) - vYarn.z);
        // Integrate a smooth, unit-area filter between the two edges.
        // Reciprocal depth varies linearly on screen even on a receding yarn.
        float pixels = vYarn.w * gl_FragCoord.w;
        // The quadratic B-spline has support [-1.5, 1.5]. Tighten it
        // gradually as the camera resolves individual threads.
        float scale = mix(0.9, 0.7, smoothstep(0.2, 1.3, pixels));
        vec2 t = (d + vec2(-0.5, 0.5) * pixels) / scale;
        vec2 outer = max(1.5 - abs(t), 0.0);
        vec2 inner = max(0.5 - abs(t), 0.0);
        vec2 edge = sign(t) * (0.5 - (outer*outer*outer - 3.0*inner*inner*inner) / 6.0);
        diffuseColor.a *= edge.y - edge.x;
      `,
      )
  }
  return material
}
