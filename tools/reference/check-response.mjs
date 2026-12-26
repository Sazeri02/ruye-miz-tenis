// Cross-check actual stationary browser serves against WASM and the native probe.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { run, verifyEvents } from './service.mjs'

const [exe, ...files] = process.argv.slice(2)
assert.ok(exe && files.length, 'Pass the response executable and at least one browser trace')
const { default: init } = await import(pathToFileURL(resolve('dist/wasm/studio.mjs')).href)
const wasm = await init()

function probe(fields, mode, count) {
  const result = spawnSync(resolve(exe), mode ? [mode] : [], {
    encoding: 'utf8', input: fields.join(' ') + '\n', timeout: 15000,
  })
  if (count === 0) {
    assert.equal(result.status, 2, 'Expected invalid input to be rejected')
    return
  }
  assert.equal(result.status, 0, result.stderr)
  const [header, ...lines] = result.stdout.trim().split('\n')
  assert.equal(lines.length, count)
  const names = header.split(',')
  return lines.map(line => {
    const values = line.split(',')
    assert.equal(values.length, names.length)
    const missed = values[names.indexOf('first')] === 'double_bounce'
    return Object.fromEntries(names.map((name, i) => {
      if (missed && ['hit', 'elevation_deg', 'speed', 'top'].includes(name)) {
        assert.equal(values[i], '')
        return [name, null]
      }
      if (name === 'mode' || name === 'first') return [name, values[i]]
      const value = Number(values[i])
      assert.ok(values[i].length && Number.isFinite(value))
      return [name, value]
    }))
  })
}

function check(file) {
  const trace = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(trace.commands.length, 1)
  const [cmd] = trace.commands
  const release = cmd.at + 1
  const point = run(wasm, 0, cmd, release)
  const agreement = verifyEvents(point.events, trace.events)
  const hitIndex = point.events.findIndex(e => e.kind === 'paddle' && e.side === 1)
  const hit = point.events[hitIndex]
  assert.ok(hit?.bracket, 'Expected a single receiving contact during the tick')
  const surface = point.events[hitIndex + 1]
  assert.ok(['table', 'net', 'floor'].includes(surface.kind))
  const {x, y, z, vx, vy, vz, wx, wy, wz} = hit.bracket.after
  const fields = [0, 0, cmd.aimX, cmd.aimZ, cmd.power, cmd.spin, hit.tick,
    hit.x, hit.y, hit.z, x, y, z, vx, vy, vz, wx, wy, wz, release]
  const [control, ...tilts] = probe(fields, '--pitch', 62)
  assert.equal(control.mode, 'control')
  assert.equal(control.hit, hit.tick)
  assert.equal(control.event_tick, surface.tick)
  assert.equal(control.first, surface.kind === 'table' ?
    (surface.side === 0 ? 'landed' : 'own') : surface.kind)
  assert.ok(Math.hypot(control.x - surface.x, control.z - surface.z) <= 1e-8)
  for (const [i, row] of tilts.entries()) {
    assert.equal(row.mode, 'pitch')
    assert.equal(row.tilt_deg, (i - 30) / 2)
  }
  assert.deepEqual({...tilts[30], mode: 'control'}, control)
  const [, ...early] = probe(fields, '--earlier', 13)
  assert.deepEqual(early.map(r => control.decision - r.decision),
    Array.from({length: 12}, (_, i) => 12 - i))
  const [, ...axes] = probe(fields, '--axes', 33)
  assert.equal(new Set(axes.map(r => [r.mode, r.power, r.spin].join(','))).size, 32)
  const [, ...grid] = probe(fields, '--grid', 232)
  assert.equal(new Set(grid.map(r => [r.power, r.spin].join(','))).size, 231)
  const [, ...push] = probe(fields, '--push', 290)
  assert.equal(new Set(push.map(r => [r.power, r.spin].join(','))).size, 289)
  assert.ok(push.every(r => r.power >= .05 && r.power <= .45 && r.spin >= -.4 && r.spin <= 0))
  const [, ...combined] = probe(fields, '--early-grid', 463)
  assert.equal(new Set(combined.map(r => [r.decision, r.power, r.spin].join(','))).size, 462)
  for (const [index, value] of [[6, hit.tick + 1], [7, hit.x + .001], [19, 0], [19, release + 1]]) {
    const edited = fields.slice()
    edited[index] = value
    probe(edited, '', 0)
  }
  probe([...fields, 'extra'], '', 0)
  const good = tilts.filter(r => r.first === 'landed' && Math.abs(r.x) <= .7125 &&
    r.z >= .05 && r.z <= 1.32).sort((a, b) => Math.abs(a.tilt_deg) - Math.abs(b.tilt_deg))
  return {release, ...agreement, hit: hit.tick, first: control.first,
    firstTick: surface.tick, nearestSampleDeg: good[0]?.tilt_deg ?? null}
}

for (const file of files) console.log(JSON.stringify(check(file)))
