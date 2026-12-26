// Positions of the presented rig, in metres. No estimates of real joint angles.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { coverage } from './coverage.mjs'

export function flexion(hip, knee, foot) {
  const unit = point => {
    const d = point.map((v,i) => v-knee[i])
    const length = Math.hypot(...d)
    assert.ok(length > 1e-6 && Number.isFinite(length), 'Degenerate leg')
    return d.map(v=>v/length)
  }
  const u = unit(hip), v = unit(foot)
  const dot = u.reduce((sum,x,i)=>sum+x*v[i],0)
  return Math.acos(Math.max(-1,Math.min(1,-dot))) * 180 / Math.PI
}

export function pose(j,side) {
  for (const key of ['hips','chest','head','rightHand','leftFoot','rightFoot',
    'leftUpperLeg','rightUpperLeg','leftLowerLeg','rightLowerLeg'])
    assert.ok(j[key]?.length === 3 && j[key].every(Number.isFinite), 'Invalid joint '+key)
  const away = side === 0 ? 1 : -1
  const d = (a,b) => Math.hypot(a[0]-b[0], a[2]-b[2])
  return {
    depth_m:away*j.hips[2],
    lateral_m:j.hips[0],
    hip_height_m:j.hips[1],
    stance_m:d(j.leftFoot,j.rightFoot),
    head_forward_m:away*(j.hips[2]-j.head[2]),
    hand_forward_m:away*(j.hips[2]-j.rightHand[2]),
    trunk_deg:Math.atan2(away*(j.hips[2]-j.chest[2]),j.chest[1]-j.hips[1])*180/Math.PI,
    left_knee_deg:flexion(j.leftUpperLeg,j.leftLowerLeg,j.leftFoot),
    right_knee_deg:flexion(j.rightUpperLeg,j.rightLowerLeg,j.rightFoot),
  }
}

export function summarize({frames,fit}) {
  const hits = coverage(frames,fit)
  const segment = frames.filter(f=>f.tick>=hits[0].after && f.tick<=hits.at(-1).after)
  const gaps = segment.slice(1).map((row,i)=>row.tick-segment[i].tick)
  assert.ok(gaps.length && gaps.every(gap=>gap>0), 'Invalid sampling interval')
  const players = [0,1].map(side=>{
    const poses = segment.map(f=>pose(f.players[side].joints,side))
    const ranges = {}
    for (const key of Object.keys(poses[0])) {
      const values = poses.map(p=>p[key])
      ranges[key] = [Math.min(...values),Math.max(...values)]
    }
    const depth = poses.map(p=>p.depth_m)
    let nearest = Infinity, retreat = 0
    for (const d of depth) {
      nearest = Math.min(nearest,d)
      retreat = Math.max(retreat,d-nearest)
    }
    return {ranges,net_depth_m:depth.at(-1)-depth[0],max_retreat_m:retreat}
  })
  return {hits, samples:segment.length,max_gap_ticks:Math.max(...gaps),players}
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url)
  console.log(JSON.stringify(summarize(JSON.parse(readFileSync(process.argv[2],'utf8'))),
    (_,x)=>typeof x==='number' ? +x.toFixed(4) : x,2))
