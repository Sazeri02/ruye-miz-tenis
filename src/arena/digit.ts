import { BufferGeometry, Float32BufferAttribute, MeshStandardMaterial } from 'three'

// Each segment overlaps the pivot to cover a bent joint.
export const overlap = 1.34

// Local +Z points from the wrist towards the tip. Reuse this closed
// cross-section for each independently scaled part of the official's hand.
export function digit() {
  const xyz = [0, 0, -0.5],
    idx: number[] = []
  for (const [z, w, h] of [
    [-0.361, 0.421, 0.456],
    [0.076, 0.514, 0.511],
    [0.365, 0.442, 0.391],
  ] as const) {
    const first = xyz.length / 3
    for (let i = 0; i < 8; i++) {
      const t = ((i + 0.5) * Math.PI) / 4
      const a = first + i,
        b = first + ((i + 1) % 8)
      xyz.push(w * Math.cos(t), h * Math.sin(t), z)
      if (first === 1) idx.push(0, b, a)
      else idx.push(a - 8, b - 8, a, b - 8, b, a)
      if (first === 17) idx.push(a, b, 25)
    }
  }
  xyz.push(0, 0, 0.5)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(xyz, 3))
  geometry.setIndex(idx)
  geometry.computeVertexNormals()
  return geometry
}

// The unculled batch is two consecutive sets of 15 instances, each with
// palm, four three-link fingers and two thumb links. Shade in the local
// coordinates of the element to keep the nail on the last link as it curls.
export function handSkin() {
  const material = new MeshStandardMaterial({ roughness: 0.73 })
  material.name = 'arena/hand'
  material.onBeforeCompile = (shader) => {
    const varying = 'varying vec3 digitPoint;\nvarying float digitID;\n'
    shader.vertexShader =
      varying +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
    #include <begin_vertex>
    digitPoint=position;
    digitID=float(gl_InstanceID % 15);
   `,
      )
    shader.fragmentShader =
      varying +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `
    #include <color_fragment>
    vec3 q=digitPoint;
    float link=floor(digitID+0.5);
    vec2 aa=clamp(fwidth(q.xz),0.002,0.18);
    float nail=0.0;
    float dorsal=smoothstep(0.18,0.33,q.y);
    float nearSkin=1.0-smoothstep(0.075,0.18,max(aa.x,aa.y));
    float bounce=smoothstep(-0.46,0.31,q.y);
    diffuseColor.rgb*=mix(vec3(0.61,0.49,0.45),vec3(1.05,1.0,0.98),bounce);
    if(link>0.5) {
      float fold=abs(q.z+0.224+0.16*q.x*q.x);
      float line=1.0-smoothstep(0.006,0.017+aa.y,fold);
      line+=0.55*(1.0-smoothstep(0.006,0.014+aa.y,abs(fold-0.053)));
      diffuseColor.rgb*=1.0-0.19*line*dorsal*nearSkin;
      if(mod(link,3.0)<0.5 || link>13.5){
        vec2 p=abs(vec2(q.x,q.z-0.143))-vec2(0.146,0.125);
        float d=length(max(p,0.0))+min(max(p.x,p.y),0.0)-0.109;
        float edge=max(aa.x,aa.y)*0.66;
        nail=dorsal*nearSkin*(1.0-smoothstep(-edge,edge,d));
        float cuticle=1.0-smoothstep(0.001,edge+0.021,abs(d));
        diffuseColor.rgb*=1.0-0.29*cuticle*dorsal*nearSkin;
        vec3 plate=diffuseColor.rgb*vec3(1.21,1.31,1.47);
        plate+=vec3(0.069,0.047,0.041)*smoothstep(0.314,0.352,q.z);
        diffuseColor.rgb=mix(diffuseColor.rgb,plate,nail);
      }
    }
   `,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `
     #include <roughnessmap_fragment>
     roughnessFactor=mix(roughnessFactor,0.37,nail);
   `,
        )
  }
  return material
}
