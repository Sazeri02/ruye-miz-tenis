// Vite dev root. Accelerate only the scheduling of the real application loop.
// The test supplies commands, observes the engine, and never edits a score.
const assert = require('node:assert/strict');
const { launch, localURL } = require('./browser.cjs');

async function play(page) {
  await page.route(/\/src\/app\/loop\.ts(?:\?.*)?$/, async route => {
    const src = new URL(route.request().url());
    if (src.searchParams.has('qa-real')) return route.continue();
    src.searchParams.set('qa-real', '1');
    return route.fulfill({ contentType: 'text/javascript', body: `
      import { createLoop as create } from ${JSON.stringify(src.href)}
      import { driver } from '/tests/qa/intent.mjs'
      import { PlayerInput } from '/src/controls/input.ts'
      import { commandFor } from '/src/controls/commands.ts'
      export function createLoop(engine, modules) {
        const log = window.__series = { events: [], tick: 0, done: false, reset: false, again: [] }
        const original = engine.step
        engine.step = cmd => {
          const result = original(cmd)
          const { events, state } = result
          if (!log.done) {
            if (state.tick !== ++log.tick) throw Error('skipped WASM tick')
            for (const e of events) log.events.push({ ...e, score: state.score })
            log.done = state.phase === 'match'
          } else if (log.reset) {
            for (const e of events) log.again.push({ ...e, score: state.score })
          }
          return result
        }
        const loop = create(engine, modules, 2)
        const advance = loop.advance
        let tick = 0
        let armed = false
        loop.advance = () => {
          if (!armed) {
            // Apply commands at the control boundary before animation and UI.
            const controls = modules.find(m => typeof m.metrics === 'function')
            if (!controls) throw Error('missing controls')
            const sample = driver(2, PlayerInput, commandFor)
            controls.input = (c, s) => Object.assign(c, sample(s))
            armed = true
          }
          let result
          for (let i = 0; i < 64; ++i) {
            result = advance(Math.ceil(tick * 1e6 / 240) / 1000)
            if (result.dropped) throw Error('dropped simulation steps')
            if (log.done && !log.reset) {
              if (result.tick < log.tick) {
                log.reset = true
                tick = 0
                armed = false
              }
              break
            }
            if (log.reset && (!log.continue || log.again.some(e => e.kind === 'point'))) break
            tick += 16
            if (tick > 160000) throw Error('match did not finish')
          }
          return result
        }
        return loop
      }` });
  });
}

function expected(events) {
  const games = [], points = [0, 0], played = [0, 0], won = [0, 0], speed = [0, 0];
  let last = -1, longest = 0;
  for (const [i, e] of events.entries()) {
    if (e.kind === 'serve') last = i;
    if (e.kind === 'let') last = -1;
    if (e.kind === 'point') {
      assert.ok(last >= 0);
      const server = events[last].side;
      points[e.side]++;
      played[server]++;
      if (e.side === server) won[server]++;
      const hits = events.slice(last, i).filter(event => event.kind === 'paddle');
      longest = Math.max(longest, hits.length);
      for (const hit of hits) speed[hit.side] = Math.max(speed[hit.side], hit.speed);
      last = -1;
    }
    if (e.kind === 'game') games.push(e.score);
  }
  assert.equal(events.at(-1).kind, 'match');
  assert.ok(games.length >= 3 && games.length <= 5);
  return { games, longest, rows: [points.map(String),
    played.map((n, i) => n ? won[i] + '/' + n : '—'),
    speed.map(n => n ? Math.round(n * 3.6) + ' km/h' : '—')] };
}

async function run() {
  const target = localURL(process.argv[2]);
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', e => {
      if (e.type() === 'error' && !e.location().url.endsWith('/favicon.ico')) errors.push(e.text());
    });
    page.setDefaultTimeout(60000);
    await play(page);
    await page.goto(target);
    await page.waitForFunction(() => window.__series?.done || document.body.textContent.includes('Unable to start'),
      null, {timeout: 180000});
    assert.deepEqual(errors, []);
    const { events, tick, done } = await page.evaluate(() => window.__series);
    console.log({ tick, done, events: events.length });
    assert.ok(done);
    const exp = expected(events);
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('button', { name: 'Match stats' }).click();
    const cells = await dialog.locator('tbody tr').evaluateAll(rows =>
      rows.map(row => Array.from(row.querySelectorAll('td'), td => td.textContent)));

    if (process.env.QA_CAPTURE) await page.screenshot({ path: process.env.QA_CAPTURE });
    assert.deepEqual(cells, exp.rows);
    assert.match(await dialog.locator('.tt-longest').innerText(), new RegExp(' ' + exp.longest + ' shots?'));
    const games = [];
    for (let n = 0; n < exp.games.length; n += 3) {
      if (n) await dialog.getByRole('button', { name: 'More games' }).click();
      games.push(...await dialog.locator('.tt-result-row strong').allTextContents());
    }
    assert.deepEqual(games, exp.games.map(([x, y]) => Math.max(x, y) + '–' + Math.min(x, y)));
    await dialog.getByRole('button', { name: 'Back' }).click();
    await dialog.getByRole('button', { name: 'Play again' }).click();
    await page.waitForFunction(() => window.__series.reset);
    assert.deepEqual(await page.locator('.tt-points').allTextContents(), ['0', '0']);
    assert.deepEqual(await page.locator('.tt-games').allTextContents(), ['0', '0']);
    await page.evaluate(() => { window.__series.continue = true; });
    await page.waitForFunction(() => window.__series.again.some(e => e.kind === 'point'));
    const again = await page.evaluate(() => window.__series.again);
    const first = events.findIndex(e => e.kind === 'point');
    assert.deepEqual(again, events.slice(0, first + 1));
    await page.getByRole('button', { name: 'Pause match' }).click();
    await dialog.getByRole('button', { name: 'Match stats' }).click();
    const fresh = await dialog.locator('tbody tr').first().locator('td').allTextContents();
    assert.deepEqual(fresh, again.at(-1).score.map(String));
    assert.equal(await dialog.locator('.tt-result-row').count(), 0);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ tick, games, fresh, firstPoint: again.at(-1).tick, rows: cells, longest: exp.longest, reset: true }));
  } finally {
    await browser.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
