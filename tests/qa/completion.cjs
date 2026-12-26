// Vite dev root. Accelerate only the scheduling of the real application loop.
// The test supplies commands, observes the engine, and never edits a score.
const assert = require('node:assert/strict');
const { launch, localURL } = require('./browser.cjs');

async function play(page, seed) {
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
        const log = window.__series = { events: [], tick: 0, done: false, reset: false, again: [], boards: [] }
        let lastState, dirty = false
        const original = engine.step
        engine.step = cmd => {
          const result = original(cmd)
          const { events, state } = result
          lastState = state
          if (events.some(e => e.kind === 'point')) dirty = true
          if (!log.done) {
            if (state.tick !== ++log.tick) throw Error('skipped WASM tick')
            for (const e of events) log.events.push({ ...e, score: state.score })
            log.done = state.phase === 'match'
          } else if (log.reset) {
            for (const e of events) log.again.push({ ...e, score: state.score })
          }
          return result
        }
        const loop = create(engine, modules, ${seed})
        const advance = loop.advance
        let tick = 0
        let armed = false
        loop.advance = () => {
          if (!armed) {
            // Apply commands at the control boundary before animation and UI.
            const controls = modules.find(m => typeof m.metrics === 'function')
            if (!controls) throw Error('missing controls')
            const sample = driver(${seed}, PlayerInput, commandFor)
            controls.input = (c, s) => Object.assign(c, sample(s))
            armed = true
          }
          let result
          for (let i = 0; i < 64; ++i) {
            result = advance(Math.ceil(tick * 1e6 / 240) / 1000)
            if (dirty) {
              const read = selector => Array.from(document.querySelectorAll(selector), e => e.textContent)
              log.boards.push({ tick: lastState.tick, points: read('.tt-points'), games: read('.tt-games'),
                state: { points: lastState.score, games: lastState.games } })
              dirty = false
            }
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

async function layout(dialog) {
  const info = await dialog.evaluate(node => {
    const clipped = [];
    const boxes = [...node.querySelectorAll('button, .tt-result-row, tbody td, thead th')];
    for (const el of boxes) {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || r.left < -1 || r.right > innerWidth + 1 ||
        r.top < -1 || r.bottom > innerHeight + 1 || el.scrollWidth > el.clientWidth + 1) {
        clipped.push({ text: el.textContent, x: r.left, y: r.top, w: r.width, h: r.height });
      }
    }
    return { width: innerWidth, height: innerHeight, boxes: boxes.length, clipped };
  });
  assert.ok(info.boxes >= 10);
  assert.deepEqual(info.clipped, [], 'statistics layout ' + JSON.stringify(info));
  return info.boxes;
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
    const seed = Number(process.argv[3] ?? 2);
    assert.ok(Number.isInteger(seed) && seed >= 0 && seed < 8);
    page.setDefaultTimeout(60000);
    await play(page, seed);
    await page.goto(target);
    await page.waitForFunction(() => window.__series?.done || document.body.textContent.includes('Unable to start'),
      null, {timeout: 180000});
    assert.deepEqual(errors, []);
    const { events, tick, done, boards } = await page.evaluate(() => window.__series);
    console.log({ seed, tick, done, events: events.length });
    assert.ok(done);
    const exp = expected(events);
    assert.equal(events.find(e => e.kind === 'serve').side, seed % 2);
    const points = events.filter(e => e.kind === 'point');
    assert.equal(boards.length, points.length);
    for (const [i, frame] of boards.entries()) {
      assert.ok(frame.tick >= points[i].tick && frame.tick - points[i].tick < 16);
      assert.deepEqual(frame.points, points[i].score.map(String));
      assert.deepEqual(frame.games, frame.state.games.map(String));
    }
    const dialog = page.getByRole('dialog');
    const winner = events.at(-1).side;
    const name = side => 'Player ' + (side + 1);
    const gameEvents = events.filter(e => e.kind === 'game');
    assert.equal(gameEvents.at(-1).side, winner);
    assert.equal(gameEvents.filter(e => e.side === winner).length, 3);
    for (const g of gameEvents) {
      assert.ok(g.score[g.side] >= 11 && g.score[g.side] - g.score[1 - g.side] >= 2);
    }
    assert.equal(await page.locator('dialog[open]').count(), 1);
    assert.equal(await dialog.getAttribute('aria-label'), name(winner) + ' wins');
    await dialog.getByRole('button', { name: 'Match stats' }).click();
    const cells = await dialog.locator('tbody tr').evaluateAll(rows =>
      rows.map(row => Array.from(row.querySelectorAll('td'), td => td.textContent)));

    if (process.env.QA_CAPTURE) await page.screenshot({ path: process.env.QA_CAPTURE });
    assert.deepEqual(cells, exp.rows);
    assert.match(await dialog.locator('.tt-longest').innerText(), new RegExp(' ' + exp.longest + ' shots?'));
    const games = [], winners = [];
    let boxes = 0;
    for (let n = 0; n < exp.games.length; n += 3) {
      if (n) await dialog.getByRole('button', { name: 'More games' }).click();
      for (const [width, height] of [[640, 360], [390, 844], [960, 540]]) {
        await page.setViewportSize({ width, height });
        boxes += await layout(dialog);
      }
      winners.push(...await dialog.locator('.tt-result-row bdi').allTextContents());
      games.push(...await dialog.locator('.tt-result-row strong').allTextContents());
    }
    if (exp.games.length > 3) {
      await dialog.getByRole('button', { name: 'First games' }).click();
      assert.deepEqual(await dialog.locator('.tt-result-row strong').allTextContents(), games.slice(0, 3));
    }
    assert.deepEqual(winners, exp.games.map(([x, y]) => name(x > y ? 0 : 1)));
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
    if (process.env.QA_CAPTURE) {
      await page.screenshot({ path: process.env.QA_CAPTURE + '.restart.png' });
    }
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ seed, tick, games, winner, winners, boxes, boardUpdates: boards.length, fresh, firstPoint: again.at(-1).tick, rows: cells, longest: exp.longest, reset: true }));
  } finally {
    await browser.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
