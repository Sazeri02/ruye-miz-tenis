import { barrier, barrierBrace, cabinet, cameraLens, foldedTowel, scoreLens } from './courtside'
import { blazer } from './blazer'
import { channelLetters, channelLens } from './lettering'
import { digit, handSkin } from './digit'
import { galleryHead, galleryLegs, gallerySkin } from './gallery'
import { binding, tapeCloth } from './binding'
import { screwThread } from './screw'
import { apronRail, powderCoat, rubberPad, socketHead } from './hardware'
import { spectatorCloth } from './wardrobe'
import { bucketSeat } from './seat'
import { glazing, grabRail, terraceSection } from './terrace'
import { portrait, officialSkin } from './portrait'
import { netYarn } from './thread'
import { sportsFloor, weldedMat } from './floor'
import { roundedLimb, galleryArm, galleryJacket, head, hair, shirt, trouserLeg, profile } from './crowd'
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  Group,
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  MeshBasicMaterial,
  type Material,
  Quaternion,
  IcosahedronGeometry,
  Vector3,
} from 'three'

export type Point = [number, number, number]
export type Finish =
  | 'casing'
  | 'terry'
  | 'channel'
  | 'wardrobe'
  | 'binding'
  | 'seating'
  | 'yarn'
  | 'paint'
  | 'floor'
  | 'display'
  | 'complexion'
  | 'umpire'
  | 'face'
  | 'apron'
  | 'lacquer'
  | 'alloy'
  | 'fitting'
  | 'powder'
  | 'glass'
  | 'diode'
  | 'vinyl'
  | 'fabric'
  | 'hand'

type Shape =
  | 'rolls'
  | 'barrier'
  | 'brace'
  | 'cabinet'
  | 'lens'
  | 'towel'
  | 'segment'
  | 'blazer'
  | 'RUYE MIZ'
  | 'MIZ'
  | 'RUYE'
  | 'digit'
  | 'pane'
  | 'grab'
  | 'terrace'
  | 'nosing'
  | 'seat'
  | 'tape'
  | 'screw'
  | 'rail'
  | 'pad'
  | 'stud'
  | 'socket'
  | 'portrait'
  | 'gallery'
  | 'forearm'
  | 'jacket'
  | 'lap'
  | 'oval'
  | 'leg'
  | 'limb'
  | 'shirt'
  | 'hair'
  | 'block'
  | 'open-beam'
  | 'round'
  | 'wire'
  | 'head'

function makeGeometry(shape: Shape): BufferGeometry {
  switch (shape) {
    case 'rolls':
      return weldedMat()
    case 'barrier':
      return barrier()
    case 'brace':
      return barrierBrace()
    case 'cabinet':
      return cabinet()
    case 'segment':
      return scoreLens()
    case 'towel':
      return foldedTowel()
    case 'lens':
      return cameraLens()
    case 'blazer':
      return blazer()
    case 'RUYE MIZ':
    case 'MIZ':
    case 'RUYE':
      return channelLetters(shape)
    case 'digit':
      return digit()
    case 'pane':
      return glazing()
    case 'grab':
      return grabRail()
    case 'terrace':
    case 'nosing':
      return terraceSection(shape)
    case 'seat':
      return bucketSeat()
    case 'tape':
      return binding()
    case 'rail':
      return apronRail()
    case 'pad':
      return rubberPad()
    case 'stud': {
      // The flats of each locknut run from the pad into the sill.
      const stud = new CylinderGeometry(0.5, 0.5, 1, 6, 1, true).toNonIndexed()
      stud.computeVertexNormals()
      return stud
    }
    case 'socket':
      return socketHead()
    case 'screw':
      return screwThread()
    case 'portrait':
      return portrait()
    case 'gallery':
      return galleryHead()
    case 'oval': {
      const mesh = new IcosahedronGeometry(0.5)
      const positions = mesh.getAttribute('position')
      const normals = mesh.getAttribute('normal')
      for (let i = 0; i < positions.count; i++)
        normals.setXYZ(i, 2 * positions.getX(i), 2 * positions.getY(i), 2 * positions.getZ(i))
      return mesh
    }
    case 'leg':
      return trouserLeg()
    case 'forearm':
      return galleryArm()
    case 'jacket':
      return galleryJacket()
    case 'lap':
      return galleryLegs()
    case 'open-beam': {
      // Ends are entirely buried in adjoining structural beams.
      const box = new BoxGeometry()
      const normal = box.getAttribute('normal')
      box.clearGroups()
      box.setIndex(Array.from(box.index!.array).filter(i => normal.getY(i) === 0))
      return box
    }
    case 'block':
      return new BoxGeometry()
    case 'limb':
      return roundedLimb()
    case 'wire':
      return new CylinderGeometry(0.5, 0.5, 1, 5, 1, true)
    case 'round':
      return new CylinderGeometry(0.5, 0.5, 1, 16)
    case 'head':
      return head()
    case 'shirt':
      return shirt()
    case 'hair':
      return hair()
  }
}

function makeSurface(finish: Finish) {
  if (finish === 'umpire') return officialSkin()
  if (finish === 'channel') return channelLens()
  if (finish === 'hand') return handSkin()
  if (finish === 'complexion') return gallerySkin()
  if (finish === 'binding') return tapeCloth()
  if (finish === 'wardrobe') return spectatorCloth()
  if (finish === 'yarn') return netYarn()
  if (finish === 'powder') return powderCoat()
  if (finish === 'paint') throw new Error('Register inlaid paint before building panels')
  if (finish === 'floor') return sportsFloor()
  if (finish === 'display') {
    const material = new MeshBasicMaterial({ toneMapped: false })
    material.name = 'arena/display'
    return material
  }
  const properties = {
    // A subpixel depth slope on edge-on vertical rails can put individual
    // MSAA samples in front of the playing field. Bias just these rails by
    // half the depth change across a pixel. Geometry and shadows stay fixed.
    apron: {
      roughness: 0.48,
      metalness: 0.21,
      polygonOffset: true,
      polygonOffsetFactor: 0.5,
      polygonOffsetUnits: 1,
    },
    terry: { vertexColors: true, roughness: 0.96 },
    casing: { vertexColors: true, roughness: 0.58, metalness: 0.17 },
    seating: { vertexColors: true, roughness: 0.62, metalness: 0.04 },
    lacquer: { roughness: 0.56, metalness: 0.12 },
    fitting: { vertexColors: true, roughness: 0.32, metalness: 0.59 },
    alloy: { roughness: 0.35, metalness: 0.62 },
    glass: { roughness: 0.14, transparent: true, opacity: 0.145, depthWrite: false },
    diode: { roughness: 0.54, emissive: 0x254056, emissiveIntensity: 0.65 },
    vinyl: { roughness: 0.82 },
    face: { vertexColors: true, roughness: 0.91 },
    fabric: { roughness: 0.95 },
  }
  const material = new MeshStandardMaterial(properties[finish])
  material.name = 'arena/' + finish
  return material
}

type Batch = {
  geometry: BufferGeometry
  surface: Material
  matrices: Matrix4[]
  tints: number[]
  shadow: boolean
}

const up = new Vector3(0, 1, 0)

// Build in local metres. Transform each stand once at construction, then draw
// identical parts on all four sides in a single batch, including their colours.
export class Parts {
  private readonly groups = new Map<string, Batch>()
  private readonly shapes = new Map<Shape, BufferGeometry>()
  private readonly surfaces = new Map<Finish, Material>()
  private readonly frame = new Matrix4()

  registerPaint(material: Material) {
    this.surfaces.set('paint', material)
  }

  at(x: number, z: number, yaw = 0) {
    this.frame.makeRotationY(yaw).setPosition(x, 0, z)
  }

  solid(
    shape: Shape,
    finish: Finish,
    tint: number,
    centre: Point,
    size: Point,
    rotation: Point | Quaternion = [0, 0, 0],
    name = '',
    shadow = false,
  ) {
    const key = name || finish + '-' + shape + (shadow ? '-shadow' : '')
    let batch = this.groups.get(key)
    if (!batch) {
      const geometry = this.shapes.get(shape) ?? makeGeometry(shape)
      const surface = this.surfaces.get(finish) ?? makeSurface(finish)
      this.shapes.set(shape, geometry)
      this.surfaces.set(finish, surface)
      batch = { geometry, surface, matrices: [], tints: [], shadow }
      this.groups.set(key, batch)
    }
    const q =
      rotation instanceof Quaternion ? rotation : new Quaternion().setFromEuler(new Euler(...rotation))
    batch.matrices.push(
      new Matrix4().compose(new Vector3(...centre), q, new Vector3(...size)).premultiply(this.frame),
    )
    batch.tints.push(tint)
    return batch.tints.length - 1
  }

  box(
    finish: Finish,
    tint: number,
    centre: Point,
    size: Point,
    rotation: Point = [0, 0, 0],
    name = '',
    shadow = false,
  ) {
    this.solid('block', finish, tint, centre, size, rotation, name, shadow)
  }

  span(
    finish: Finish,
    tint: number,
    start: Point,
    end: Point,
    width: number,
    depth = width,
    shape: Shape = 'block',
    shadow = false,
    name = '',
  ) {
    const a = new Vector3(...start),
      b = new Vector3(...end)
    const delta = b.clone().sub(a)
    const length = delta.length()
    const orientation = new Quaternion().setFromUnitVectors(up, delta.normalize())
    return this.solid(
      shape,
      finish,
      tint,
      a.lerp(b, 0.5).toArray(),
      [width, length, depth],
      orientation,
      name,
      shadow,
    )
  }

  build() {
    const root = new Group()
    root.name = 'Arena'
    const tint = new Color()
    for (const [name, { geometry, surface, matrices, tints, shadow }] of this.groups) {
      const mesh = new InstancedMesh(geometry, surface, matrices.length)
      mesh.name = name
      mesh.castShadow = shadow
      mesh.receiveShadow = !surface.transparent
      matrices.forEach((m, i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, tint.setHex(tints[i]!))
      })
      mesh.computeBoundingSphere()
      root.add(mesh)
    }
    this.groups.clear()
    return root
  }
}
