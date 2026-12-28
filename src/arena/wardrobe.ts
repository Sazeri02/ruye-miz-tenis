import { MeshStandardMaterial } from 'three'

// Cut and seam details in garment-local coordinates. Keep the selection tied
// to each physical seat, because draw indices change between camera cuts.
export function spectatorCloth() {
  const material = new MeshStandardMaterial({ roughness: 0.93 })
  material.name = 'arena/wardrobe'
  material.onBeforeCompile = (shader) => {
    const shared = 'varying vec3 garment;\nvarying vec2 cut;\n'
    shader.vertexShader =
      shared +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
      #include <begin_vertex>
      garment = position;
      vec3 seed = fract(instanceMatrix[3].xyz * vec3(0.137,0.183,0.199));
      seed += dot(seed,seed.yzx+17.81);
      cut = vec2(floor(8.0*fract((seed.x+seed.y)*seed.z)),fract(seed.x*seed.y));
    `,
      )
    shader.fragmentShader =
      shared +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `
      #include <color_fragment>
      // Even a constant per-instance value can drift under perspective
      // interpolation. Recover the integral style before testing the cut.
      float style = floor(cut.x+0.5);
      float x = abs(garment.x);
      float y = garment.y;
      vec2 aa = clamp(fwidth(garment.xy),vec2(0.002),vec2(0.095));
      float front = smoothstep(0.09,0.27,garment.z);
      float vneck = float(style == 2.0 || style == 4.0 || style == 6.0);
      float neck = y - mix(1.94*x*x+0.37,0.81*x+0.287,vneck);
      float span = clamp(fwidth(neck)*0.63,0.002,0.09);
      float piping = 1.0-smoothstep(0.014-span,0.014+span,abs(neck+0.028));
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
      } else if(style < 3.5) {
        float panel = smoothstep(0.136-aa.y,0.136+aa.y,y+0.16*x);
        fabric *= mix(0.75,1.12,panel);
      } else if(style < 4.5) {
        float edge = 1.0-smoothstep(0.029-aa.x,0.029+aa.x,abs(x-0.215));
        fabric *= 1.0-0.57*raglan;
        fabric = mix(fabric,trim,edge*front*0.54);
      } else if(style == 6.0) {
        // Open warm-up jacket. The inner tee and facing follow the
        // garment through the shoulder turn, even on a camera cut.
        float opening = x - 0.104 - 0.052*y - 0.31*max(0.0,y-0.18);
        float inside = 1.0-smoothstep(-aa.x,aa.x,opening);
        float facing = 1.0-smoothstep(0.027-aa.x,0.027+aa.x,abs(opening));
        fabric = mix(fabric,trim,inside*front);
        fabric *= 1.0-0.54*facing*front;
      } else if(style == 7.0) {
        // Broad ribbing survives reduction to the broadcast framing.
        float chest = 1.0-smoothstep(0.13-aa.y,0.13+aa.y,abs(y-0.061));
        fabric *= 1.0-0.47*chest;
        fabric = mix(fabric,trim,band*0.38);
      }
      float seam = 1.0-smoothstep(0.012-aa.x,0.012+aa.x,abs(x+0.58*y-0.49));
      fabric *= 1.0-0.21*seam;
      float shade = mix(0.52,1.0,smoothstep(-0.5,0.21,y));
      shade *= 1.0-0.47*rim;
      // Compression folds gather above the seated lap, with a single
      // diagonal crease pulled from each armpit. Fade before undersampling.
      float detail = 1.0-smoothstep(0.028,0.088,max(aa.x,aa.y));
      float bend = y+0.19-0.42*x*x+(cut.y-0.5)*garment.x*0.39;
      float folds = sin(47.0*bend+cut.y*7.0)*exp2(-42.0*bend*bend);
      float pinch = y+0.095-0.72*x+cut.y*0.084;
      float sleeve = sin(37.0*pinch)*exp2(-107.0*pinch*pinch);
      shade *= 1.0+front*detail*(0.14*folds+0.13*sleeve);
      shade *= 1.0-front*0.33*smoothstep(0.22,0.435,y-1.6*x*x);
      float collar = (style<1.5 || style==4.0) ? 0.55 : 0.0;
      fabric = mix(fabric,trim,collar*piping*front);
      diffuseColor.rgb = fabric*shade;
    `,
      )
  }
  return material
}
