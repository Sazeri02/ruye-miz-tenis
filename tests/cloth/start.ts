import type { Snapshot } from '../../src/contracts'

export const inspectionPose = (): Snapshot => ({
  tick: 0, score: [0,0], games: [0,0], phase: 'rally', server: 0,
  players: [
    { position: {x:0,y:0,z:2}, paddle: {x:0.35,y:1.18,z:1.53}, rotation: {x:0,y:1,z:0,w:0} },
    { position: {x:0,y:0,z:-2}, paddle: {x:-0.35,y:1.18,z:-1.53}, rotation: {x:0,y:0,z:0,w:1} },
  ],
  ball: { position: {x:0,y:1,z:0}, velocity: {x:0,y:0,z:0}, spin: {x:0,y:0,z:0} },
})
