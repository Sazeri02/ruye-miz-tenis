import { expect, test } from 'vitest'
import { PerspectiveCamera, Vector3 } from 'three'
import { fitCourt } from '../../src/app/framing'

test('all corners stay inside the 7% safe area at portrait, landscape and ultrawide aspects', () => {
  const camera = new PerspectiveCamera(34)
  for (const aspect of [320/900, 390/844, 1, 4/3, 16/9, 21/9]) {
    camera.aspect = aspect
    fitCourt(camera)
    for (const side of [-1, 1]) for (const end of [-1, 1]) {
      for (const [x,y,z] of [[.7625,.76,1.37],[.915,.9125,0],[.65,0,1.1]]) {
        const p = new Vector3(x*side, y, z*end).project(camera)
        expect(Math.max(Math.abs(p.x), Math.abs(p.y))).toBeLessThan(.86001)
      }
    }
  }
})
