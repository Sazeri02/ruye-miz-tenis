import { MeshStandardMaterial } from 'three'

// Cut and seam details in garment-local coordinates. Keep the selection tied
// to each physical seat, because draw indices change between camera cuts.
export function spectatorCloth() {
  const material = new MeshStandardMaterial({ roughness: 0.93 })
  material.name = 'arena/wardrobe'
  material.onBeforeCompile = (shader) => {
    const shared = 'varying vec3 garment;\nvarying float style;\n'
    shader.vertexShader =
      shared +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      garment = position;
      vec3 seed = fract(instanceMatrix[3].xyz * vec3(0.137,0.183,0.199));
      seed += dot(seed,seed.yzx+17.81);
      style = floor(4.0*fract((seed.x+seed.y)*seed.z));
    `,
      )
    shader.fragmentShader =
      shared +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      float x = abs(garment.x);
      float y = garment.y;
      vec2 aa = clamp(fwidth(garment.xy),vec2(0.002),vec2(0.095));
      float front = smoothstep(0.09,0.27,garment.z);
      float neck = y - 1.94*x*x - (style < 0.5 ? 0.316 : 0.378);
      float rim = smoothstep(-0.009-aa.y,-0.009+aa.y,neck);
      float placket = (1.0-smoothstep(0.011-aa.x,0.011+aa.x,x))*front;
      float raglan = smoothstep(0.49-aa.x,0.49+aa.x,x+0.58*y);
      float band = 1.0-smoothstep(0.038-aa.y,0.038+aa.y,abs(y-0.131));
      vec3 fabric = diffuseColor.rgb;
      vec3 trim = mix(fabric,vec3(0.44,0.48,0.53),0.31);
      if(style < 0.5) {
        fabric *= mix(1.0,0.52,raglan);
        fabric = mix(fabric,trim,placket*0.76);
      } else if(style < 1.5) {
        fabric = mix(fabric,trim,band);
        fabric *= mix(1.0,0.72,raglan);
      } else if(style < 2.5) {
        fabric *= 1.0-0.57*placket;
      }
      float seam = 1.0-smoothstep(0.012-aa.x,0.012+aa.x,abs(x+0.58*y-0.49));
      fabric *= 1.0-0.21*seam;
      float shade = mix(0.52,1.0,smoothstep(-0.5,0.21,y));
      shade *= 1.0-0.47*rim;
      diffuseColor.rgb = fabric*shade;
    `,
      )
  }
  return material
}
