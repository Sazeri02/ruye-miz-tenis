import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial } from 'three'

// Four rings travel from inside the shirt collar to inside the hair.
// Keep the narrower neck attached to the jaw, even in the point camera.
export function galleryHead() {
  const xyz: number[] = [],
    rgb: number[] = [],
    index: number[] = []
  const layers = [
    [
      [0, -0.742, 0.113],
      [0.24, -0.742, -0.136],
      [0, -0.742, -0.307],
      [-0.24, -0.742, -0.136],
    ],
    [
      [0, -0.402, 0.383],
      [0.357, -0.302, 0.217],
      [0.291, -0.276, -0.277],
      [-0.291, -0.276, -0.277],
      [-0.357, -0.302, 0.217],
    ],
    [
      [0, -0.122, 0.602],
      [0.222, -0.076, 0.435],
      [0.481, -0.046, 0.073],
      [0.257, -0.052, -0.384],
      [-0.257, -0.052, -0.384],
      [-0.481, -0.046, 0.073],
      [-0.222, -0.076, 0.435],
    ],
    [
      [0, 0.254, 0.397],
      [0.388, 0.222, 0.12],
      [0.272, 0.216, -0.305],
      [-0.272, 0.216, -0.305],
      [-0.388, 0.222, 0.12],
    ],
  ] as const
  let last = 0
  for (const layer of layers) {
    const first = xyz.length / 3,
      n = layer.length
    for (const [x, y, z] of layer) {
      xyz.push(x, y, z)
      const t = first === 0 ? 0.46 : first === 4 ? 0.78 : 1
      rgb.push(t, t, t)
    }
    // Match the two perimeters by relative angle, preserving each contour.
    for (let i = 0, j = 0; last && (i < last || j < n);) {
      const a = first - last + (i % last),
        b = first + (j % n)
      if ((i + 1) * n <= (j + 1) * last) index.push(a, first - last + (++i % last), b)
      else index.push(a, first + (++j % n), b)
    }
    last = n
  }
  const mesh = new BufferGeometry()
  mesh.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  mesh.setAttribute('color', new Float32BufferAttribute(rgb, 3))
  mesh.setIndex(index)
  mesh.computeVertexNormals()
  return mesh
}

// At this distance projecting thin triangles for a lid or lip aliases badly.
// Dye those accents in local face coordinates and filter by pixel footprint.
export function gallerySkin() {
  const skin = new MeshStandardMaterial({ vertexColors: true, roughness: 0.89 })
  skin.name = 'arena/gallery'
  skin.onBeforeCompile = (shader) => {
    const shared = 'varying vec3 skinPoint;\n'
    shader.vertexShader =
      shared +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nskinPoint=position;',
      )
    shader.fragmentShader =
      shared +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
    #include <color_fragment>
    vec2 uv=vec2(abs(skinPoint.x),skinPoint.y);
    vec2 aa=clamp(fwidth(skinPoint.xy),0.003,0.119);
    float x=uv.x-0.186;
    float eye=length(vec2(x,(uv.y+0.017-0.035*x)*3.5));
    float edge=length(aa*vec2(0.5,1.15));
    float socket=1.0-smoothstep(0.06,0.138,length(vec2(x,(uv.y+0.008)*1.8)));
    float lid=1.0-smoothstep(0.072-edge,0.072+edge,eye);
    float brow=1.0-smoothstep(0.013-aa.y,0.013+aa.y,abs(uv.y-0.034+1.34*x*x));
    brow*=1.0-smoothstep(0.063,0.119,abs(x));
    float lip=1.0-smoothstep(0.014-aa.y,0.014+aa.y,abs(uv.y+0.248-0.27*uv.x*uv.x));
    lip*=1.0-smoothstep(0.075,0.141,uv.x);
    float bridge=1.0-smoothstep(0.015-aa.y,0.015+aa.y,abs(uv.y+0.149));
    bridge*=1.0-smoothstep(0.014,0.045,abs(uv.x-0.037));
    float face=smoothstep(0.21,0.319,skinPoint.z)*(1.0-smoothstep(0.08,0.119,max(aa.x,aa.y)));
    vec3 shade=vec3((1.0-0.26*socket)*(1.0-0.77*lid)*(1.0-0.62*brow)*(1.0-0.45*bridge));
    shade*=mix(vec3(1.0),vec3(0.66,0.33,0.36),lip);
    diffuseColor.rgb*=mix(vec3(1.0),shade,face);
   `,
      )
  }
  return skin
}

// Two bent legs instead of one solid lap. The ends are buried in the
// tread and shirt. Keep the same 24 triangles and a single instance.
export function galleryLegs() {
  const xyz: number[] = [],
    faces: number[] = []
  for (const sign of [-1, 1]) {
    // At the knee the forward face curves up into the top of the thigh.
    const start = xyz.length / 3
    for (const [x, width, y, z, backY, backZ] of [
      [0.128, 0.059, -0.002, 0.467, -0.002, 0.226],
      [0.117, 0.073, 0.525, 0.387, 0.39, 0.242],
      [0.095, 0.079, 0.532, -0.025, 0.407, -0.045],
    ] as const) {
      const mid = sign * x
      xyz.push(mid + width, y, z, mid, backY, backZ, mid - width, y, z)
    }
    for (let i = 0; i < 6; i++) {
      const j = start + i,
        k = i % 3 === 2 ? j - 2 : j + 1
      faces.push(j, k, j + 3, k, k + 3, j + 3)
    }
  }
  const mesh = new BufferGeometry()
  mesh.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  mesh.setIndex(faces)
  mesh.computeVertexNormals()
  return mesh
}
