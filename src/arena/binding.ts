import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial } from 'three'

// Straight tensioned cable, two cloth returns and a lower folded hem.
// Profile samples are millimetres relative to the middle of the tape.
// Only length is scaled when installing between the two sleeves.
export function binding() {
  const side = [
    [-7.5, 1.06, 0.73],
    [-7.2, 1.23, 0.96],
    [-6.5, 1.23, 0.99],
    [-6.15, 1.05, 0.73],
    [-5.9, 1.13, 0.96],
    [4.01, 1.13, 0.98],
    [4.53, 1.02, 0.78],
    [4.94, 1.34, 0.96],
    [5.91, 1.59, 1],
    [6.71, 1.38, 1],
    [7.28, 0.8, 1],
  ]
  const outline = [
    ...side,
    [7.5, 0, 1],
    ...side
      .slice()
      .reverse()
      .map(([y, z, tone]) => [y, -z, tone]),
  ]
  const points: number[] = [],
    shades: number[] = [],
    idx: number[] = []
  const n = outline.length
  for (let i = 0; i < n; i++) {
    const [y, z, tone] = outline[i]!
    for (const x of [-0.5, 0.5]) {
      points.push(x, y * 0.001, z * 0.001)
      shades.push(tone, tone, tone)
    }
    const a = i * 2,
      b = ((i + 1) % n) * 2
    idx.push(a, a + 1, b, b, a + 1, b + 1)
  }
  // Cap the section separately so its normals never tilt the long seam.
  for (const sign of [-1, 1]) {
    const centre = points.length / 3
    points.push(sign * 0.5, 0, 0)
    shades.push(0.8, 0.8, 0.8)
    for (let i = 0; i < n; i++) {
      const [y, z, tone] = outline[i]!
      points.push(sign * 0.5, y * 0.001, z * 0.001)
      shades.push(tone, tone, tone)
      const a = centre + i + 1,
        b = centre + 1 + ((i + 1) % n)
      if (sign > 0) idx.push(centre, b, a)
      else idx.push(centre, a, b)
    }
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(points, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(shades, 3))
  geometry.setIndex(idx)
  geometry.computeVertexNormals()
  return geometry
}

// Two lockstitch rows at replay distance. Suppress the fine weave and then
// the stitches independently when their repeat is below the pixel footprint.
export function tapeCloth() {
  const cloth = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 })
  cloth.name = 'arena/binding'
  cloth.onBeforeCompile = (shader) => {
    const varying = 'varying vec2 tapeMM;\n'
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      tapeMM=1000.0*position.xy*vec2(length(instanceMatrix[0].xyz),1.0);
    `,
      )
    shader.fragmentShader =
      varying +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      vec2 footprint=fwidth(tapeMM);
      float pitch=2.5;
      float x=abs(fract(tapeMM.x/pitch+0.5)-0.5)*pitch;
      float y=min(abs(tapeMM.y-3.24),abs(tapeMM.y+4.95));
      float tooth=length(vec2(max(0.0,x-0.69),y));
      float aa=clamp(0.5*max(footprint.x,footprint.y),0.025,0.3);
      float row=1.0-smoothstep(0.21-aa,0.21+aa,tooth);
      float groove=1.0-smoothstep(0.31-aa,0.31+aa,tooth);
      float detail=1.0-smoothstep(0.28,0.83,max(footprint.x,footprint.y));
      float weave=cos(14.28*tapeMM.x)*cos(14.28*tapeMM.y);
      float threads=1.0-smoothstep(0.09,0.2,max(footprint.x,footprint.y));
      diffuseColor.rgb*=1.0+detail*(0.43*row-0.31*groove)+threads*0.072*weave;
    `,
      )
  }
  return cloth
}
