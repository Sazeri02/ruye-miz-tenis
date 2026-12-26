import { TABLE, type BallState } from '../contracts';
import { Mesh, ShaderMaterial, SphereGeometry, Vector3 } from 'three';

export type Motion = Pick<BallState, 'position' | 'velocity'>;

const radius = TABLE.ballRadius;
const shutterSeconds = 1 / 800;
const maxTravel = 0.026;

// A conservative ellipsoid bounds the entire shutter interval. In view space,
// intersect the projected segment with a radius-r disc perpendicular to the
// eye ray. Its clipped length is the fraction of time this ray saw the ball.
// The opaque, separately lit ball remains sharp and owns its silhouette.
export function createExposure() {
  const displacement = new Vector3();
  const mesh = new Mesh(new SphereGeometry(1, 20, 12), new ShaderMaterial({
    uniforms: { travel: { value: displacement }, radius: { value: radius } },
    transparent: true, depthWrite: false, depthTest: true,
    vertexShader: /* glsl */ `
      uniform vec3 travel;
      uniform float radius;
      varying vec3 viewRay, centre, movement;
      void main() {
        centre = modelViewMatrix[3].xyz;
        movement = mat3(viewMatrix) * travel;
        vec3 axis = normalize(movement);
        vec3 offset = position * (radius * 1.16);
        offset += axis * dot(position, axis) * length(movement) * 0.65;
        viewRay = centre + offset;
        gl_Position = projectionMatrix * vec4(viewRay, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform mat4 projectionMatrix;
      uniform float radius;
      varying vec3 viewRay, centre, movement;
      void main() {
        vec3 ray = normalize(viewRay);
        vec3 delta = centre - ray * dot(centre, ray);
        vec3 sweep = movement - ray * dot(movement, ray);
        float span = length(sweep);
        if (span < 0.001 || dot(delta, delta) < radius * radius) discard;
        float closest = -dot(delta, sweep / span);
        float height2 = dot(delta, delta) - closest * closest;
        float halfChord = sqrt(max(radius * radius - height2, 0.));
        float start = max(-0.5 * span, closest - halfChord);
        float end = min(0.5 * span, closest + halfChord);
        float interval = end - start;
        if (interval <= 0.) discard;
        // Resolve the ball's front surface at the midpoint of visible exposure.
        // The bounding ellipsoid itself can protrude through nearby geometry.
        float t = (start + end) * 0.5 / span;
        vec3 offset = delta + sweep * t;
        float front = dot(centre + movement * t, ray)
                    - sqrt(max(0., radius * radius - dot(offset, offset)));
        vec4 clip = projectionMatrix * vec4(ray * front, 1.);
        gl_FragDepth = 0.5 + 0.5 * clip.z / clip.w;
        gl_FragColor = vec4(0.86, 0.84, 0.79, 0.64 * interval / span);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  }));
  mesh.name = 'vfx.ballExposure';
  mesh.visible = false;
  // The vertex shader expands geometry in view space, including on camera cuts.
  mesh.geometry.computeBoundingSphere();
  mesh.geometry.boundingSphere!.radius = 0.042;

  function update(ball: Motion | undefined, playbackRate = 1) {
    mesh.visible = false;
    if (!ball || !(playbackRate > 0)) return;
    const { position: p, velocity: v } = ball;
    mesh.position.set(p.x, p.y, p.z);
    displacement.set(v.x, v.y, v.z).multiplyScalar(shutterSeconds * Math.min(1, playbackRate));
    const distance = displacement.length();
    if (distance < 0.003 || !Number.isFinite(distance + mesh.position.lengthSq())) return;
    if (distance > maxTravel) displacement.multiplyScalar(maxTravel / distance);
    mesh.visible = true;
  }

  return { mesh, update, dispose() { mesh.geometry.dispose(); mesh.material.dispose(); } };
}
