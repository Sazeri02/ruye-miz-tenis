import { MeshStandardMaterial, Vector4 } from 'three'

// Keep the round threads in 3D at all scales. At match distance, spread
// subpixel yarn over a small screen footprint while conserving its opacity.
// This avoids coherent sampling of only every tenth strand on small screens.
export function netYarn() {
  const viewport = new Vector4()
  const material = new MeshStandardMaterial({ roughness: 0.95, transparent: true, depthWrite: false })
  material.name = 'arena/net-yarn'
  material.onBeforeRender = (renderer) => {
    renderer.getCurrentViewport(viewport)
  }
  material.onBeforeCompile = (shader) => {
    shader.uniforms.yarnViewport = { value: viewport }
    shader.vertexShader =
      'uniform vec4 yarnViewport;\nvarying float threadWeight;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        vec4 yarnCentre = modelViewMatrix * instanceMatrix * vec4(0.0, position.y, 0.0, 1.0);
        float clipDepth = max(0.001, (projectionMatrix * yarnCentre).w);
        float pixels = 0.5 * yarnViewport.w * projectionMatrix[1][1] *
                       length(instanceMatrix[0].xyz) / clipDepth;
        threadWeight = clamp(pixels / 1.5, 0.02, 1.0);
        transformed.xz /= threadWeight;
      `,
      )
    shader.fragmentShader =
      'varying float threadWeight;\n' +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
        #include <color_fragment>
        diffuseColor.a *= threadWeight;
      `,
      )
  }
  return material
}
