import { Box3, Matrix4, Plane, Vector3 } from 'three'
import type { Athlete } from '../../src/characters'

// Convex parts of the match paddle, in millimetres relative to the
// grip bone. The facet planes pass through the cylinder vertices.
function shaft(bottom: number, top: number, radius: number, taper: number) {
  return [
    new Plane(new Vector3(0, -1, 0), bottom),
    new Plane(new Vector3(0, 1, 0), -top),
    ...Array.from({ length: 12 }, (_, i) => {
      const a = ((i + 0.5) * Math.PI) / 6
      const k = Math.cos(Math.PI / 12)
      return new Plane(
        new Vector3(Math.sin(a), k * taper, Math.cos(a) / 0.73),
        -k * (radius + taper * bottom),
      )
    }),
  ]
}
function disc(x: number, y: number, halfThickness: number) {
  return [
    new Plane(new Vector3(0, 0, -1), -halfThickness),
    new Plane(new Vector3(0, 0, 1), -halfThickness),
    ...Array.from({ length: 48 }, (_, i) => {
      const a = ((i + 0.5) * Math.PI) / 24
      const n = new Vector3(Math.sin(a) / x, Math.cos(a) / y, 0)
      return new Plane(n, -Math.cos(Math.PI / 48) - 130 * n.y)
    }),
  ]
}
const wood = shaft(-56, 64, 18, 5 / 120)
const band = shaft(-54, -48, 18.1, 0)
const blade = disc(75, 79, 3)
// The solid blade fills the space between the two rubber sheets.
const rubber = disc(74.8, 78.8, 6)

// Clip against the convex envelope. A triangle can slice through a
// blade corner even when all its vertices are clear.
function intersects(polygon: Vector3[], planes: Plane[]) {
  for (const plane of planes) {
    const inside: Vector3[] = []
    let a = polygon[polygon.length - 1]
    let da = plane.distanceToPoint(a)
    for (const b of polygon) {
      const db = plane.distanceToPoint(b)
      const crossing = (da > 0 && db <= 0) || (db > 0 && da <= 0)
      if (crossing) inside.push(a.clone().lerp(b, da / (da - db)))
      if (db <= 0) inside.push(b)
      a = b
      da = db
    }
    if (!inside.length) return false
    polygon = inside
  }
  return true
}

export function cutsPaddle(face: Vector3[]) {
  return (
    intersects(face, wood) ||
    intersects(face, band) ||
    intersects(face, blade) ||
    intersects(face, rubber)
  )
}

// The wrist should clear a slightly larger envelope. Continue the
// taper from the upper edge of the butt band and extend the rubber
// thickness to the full perimeter of the blade.
const handleEnvelope = shaft(-56, 64, 18.1 + (8 * 5) / 120, 5 / 120)
const bladeEnvelope = disc(75, 79, 6)

export function wristClearance({ skeleton, bones, meshes }: Athlete) {
  const wrist = skeleton.bones.findIndex((b) => b.name === 'rightWrist')
  const inverse = new Matrix4(),
    local = new Matrix4(),
    bounds = new Box3()
  const checks = [meshes.skin, meshes.shoes].map((mesh) => {
    const { skinIndex } = mesh.geometry.attributes
    const ids = mesh.geometry.index!.array
    const points = new Map<number, Vector3>()
    const touchesWrist = (i: number) =>
      skinIndex.getX(i) === wrist ||
      skinIndex.getY(i) === wrist ||
      skinIndex.getZ(i) === wrist
    const vertex = (i: number) => {
      if (!points.has(i)) points.set(i, new Vector3())
      return points.get(i)!
    }
    const faces: Vector3[][] = []
    for (let i = 0; i < ids.length; i += 3) {
      const a = ids[i],
        b = ids[i + 1],
        c = ids[i + 2]
      if (touchesWrist(a) || touchesWrist(b) || touchesWrist(c))
        faces.push([vertex(a), vertex(b), vertex(c)])
    }
    if (faces.length < 160) throw Error('Missing wrist or cuff surface')
    return () => {
      local.multiplyMatrices(inverse, mesh.matrixWorld)
      for (const [i, p] of points)
        mesh.getVertexPosition(i, p).applyMatrix4(local).multiplyScalar(1000)
      for (const face of faces) {
        const { min, max } = bounds.setFromPoints(face)
        if (
          max.x >= -19 &&
          min.x <= 19 &&
          max.z >= -14 &&
          min.z <= 14 &&
          max.y >= -56 &&
          min.y <= 64 &&
          intersects(face, handleEnvelope)
        )
          return mesh.name + ' / handle'
        if (
          max.z >= -6 &&
          min.z <= 6 &&
          max.y >= 51 &&
          intersects(face, bladeEnvelope)
        )
          return mesh.name + ' / blade'
      }
    }
  })
  return () => {
    inverse.copy(bones.rightHand.matrixWorld).invert()
    return checks[0]() ?? checks[1]()
  }
}
