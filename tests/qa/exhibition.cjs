// node tests/qa/exhibition.cjs http://127.0.0.1:4173/ (or /?controlMode=tap)
// Playwright sends keyboard events or touch taps against the local release preview.
// The existing observer only reads commands and the public WASM packets.
const assert = require('node:assert/strict');
const { launch, localURL } = require('./browser.cjs');
const { observe } = require('./inputs.cjs');

const touch = process.argv.includes('--touch');
const hz = 240;
const holdTicks = 18; // 75 ms of game time
const limit = 12 * hz; // per wait, inside the observer's 4096-row buffer
const paddle = 0, table = 1, serve = 4, point = 5, letBall = 6, game = 7, match = 8;

// Stop exactly on the frame which publishes the next serve cue. Polling the
// page in real time would race the next input sample and miss a dropped edge.
async function openCourt(page, url) {
  await observe(page);
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.clock.pauseAt(new Date('2026-01-01T00:00:02Z'));
  await page.goto(url);
  await page.locator('.tt-cue').waitFor({ state: 'attached' });
  await page.evaluate(({ hz, paddle, table }) => {
    const qa = window.__qa;
    qa.pad.connected = false;
    const queue = new Map();
    let id = 0, origin, elapsed = 0;
    window.requestAnimationFrame = cb => { queue.set(++id, cb); return id; };
    window.cancelAnimationFrame = key => queue.delete(key);
    const canvas = document.querySelector('canvas[data-presenter]');
    qa.advance = ({ ticks, until }) => {
      const start = Number(canvas.dataset.tick);
      origin ??= performance.now();
      if (ticks === 0) {
        // The host also resets its fractional accumulator on a new match.
        origin += Math.ceil(elapsed * 1e6 / hz) / 1000;
        elapsed = 0;
      }
      let advanced = 0, incoming = false, bounced = false;
      do {
        // Never exceed the normal host's sixteen-step limit.
        const count = Math.min(16, ticks - advanced);
        elapsed += count;
        advanced += count;
        const callbacks = [...queue.values()];
        queue.clear();
        if (!callbacks.length) throw Error('Match loop stopped at tick ' + canvas.dataset.tick);
        for (const cb of callbacks) cb(origin + Math.ceil(elapsed * 1e6 / hz) / 1000);
        if (until && qa.log.at(-1)?.phase >= 2) break;
        if (until === 'receive') {
          // Do not mistake our own service bounce for a return opportunity.
          for (const row of qa.log.slice(-count)) {
            for (const [, kind, side] of row.events) {
              if (kind === paddle && side === 1) incoming = true;
              if (incoming && kind === table && side === 0) bounced = true;
            }
          }
          if (bounced) break;
        }
      } while (advanced < ticks);
      const rows = qa.log.splice(0);
      const values = selector => [...document.querySelectorAll(selector)].map(el => el.textContent);
      const rowsOnBoard = [...document.querySelectorAll('.tt-row')];
      const marked = cls => rowsOnBoard.flatMap((row, side) => row.classList.contains(cls) ? [side] : []);
      return {
        start, advanced, tick: Number(canvas.dataset.tick), paused: canvas.dataset.paused === 'true',
        count: rows.length, last: rows.at(-1), events: rows.flatMap(row => row.events),
        firstReady: rows.find(row => row.phase === 0)?.tick, bounced,
        strokes: rows.filter(row => row.input[6] || row.input[7]).map(({ tick, input }) => ({ tick, input })),
        points: values('.tt-points'), games: values('.tt-games'),
        gameLabel: document.querySelector('.tt-game').textContent,
        serving: marked('tt-serving'), winners: marked('tt-winner'),
        spoken: values('.tt-board [role=status]').filter(text => /^Game \d+\./.test(text)),
        cue: document.querySelector('.tt-cue').textContent,
      };
    };
  }, { hz, paddle, table });
  // The already scheduled first frame initializes the host at tick zero.
  await page.clock.fastForward(20);
  await page.getByRole('region', { name: 'Scoreboard' }).waitFor();
  return async (ticks, until) => {
    assert.ok(Number.isInteger(ticks) && ticks >= 0 && ticks <= limit, 'invalid frame budget');
    const state = await page.evaluate(arg => window.__qa.advance(arg), { ticks, until });
    // Keep the event clock in step with each group of callbacks. A key held
    // across the group charges by the simulated duration, independent of GPU speed.
    if (ticks) await page.clock.fastForward(Math.round(state.advanced * 1000 / hz));
    const expected = state.paused ? 0 : state.advanced;
    assert.equal(state.count, expected, 'unexpected number of steps from tick ' + state.start);
    assert.equal(state.tick, ticks ? state.start + expected : 0, 'unexpected host tick');
    if (state.last) {
      assert.equal(state.last.tick, state.tick);
      if (until === 'receive' && state.last.phase === 0) {
        assert.fail('still waiting for service after ready tick ' + state.start +
          ', commands ' + JSON.stringify(state.strokes));
      }
      if (until) assert.ok(state.bounced || state.last.phase >= 2,
        'no ' + until + ' within ' + ticks + ' ticks from ' + state.start);
      assert.deepEqual(state.points, state.last.score.map(String), 'HUD points at ' + state.tick);
      assert.deepEqual(state.games, state.last.games.map(String), 'HUD games at ' + state.tick);
    }
    return state;
  };
}

async function rally(page, advance, ready, server, index, where) {
  const segments = [];
  const tap = new URL(page.url()).searchParams.get('controlMode') === 'tap';
  const short = index === 1;
  const sidestep = index === 2 && server === 1;
  const button = name => page.getByRole('button', { name, exact: true });
  if (touch && !server) {
    const service = button('Serve');
    assert.ok(await service.isVisible() && await service.isEnabled(), 'touch serve at ' + where);
    const place = button('Tap to set placement');
    if (short) {
      const { width, height } = await place.boundingBox();
      await place.tap({ position: { x: width / 2, y: height * 0.9 } });
      await button('Topspin').tap();
    }
    await service.tap();
    if (short) {
      // Touch placement persists until the player explicitly recentres it.
      await place.tap();
      await button('Base spin').tap();
    }
  } else if (short && !tap) {
    await page.keyboard.down('ArrowDown');
    await page.keyboard.down('KeyE');
    await page.keyboard.down('Space');
    const hold = await advance(holdTicks);
    assert.equal(hold.cue, 'Release', 'first ready frame must accept a charge');
    segments.push(hold);
    await page.keyboard.up('Space');
    await page.keyboard.up('KeyE');
    await page.keyboard.up('ArrowDown');
  } else if (!server) {
    if (short) {
      // One-handed players can release each modifier before the next key.
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('KeyE');
    }
    await page.keyboard.press('Space');
  } else if (sidestep) {
    await page.keyboard.press('Space'); // cannot start a toss for the CPU
    await page.keyboard.down('KeyD');
    const moving = await advance(48);
    assert.ok(moving.last.input[0] > 0 && moving.last.x > ready.last.x, 'right movement');
    segments.push(moving);
    await page.keyboard.up('KeyD');
  }

  const receive = await advance(limit, 'receive');
  segments.push(receive);
  const swung = receive.last.phase === 1;
  if (sidestep) assert.equal(receive.last.input[0], 0, 'movement must stop on keyup');
  if (swung) {
    const [key, label] = [['KeyJ', 'Drive'], ['KeyU', 'Block'], ['KeyL', 'Push']][index % 3];
    if (touch) await button(label).tap();
    else await page.keyboard.press(key);
    segments.push(await advance(limit, 'decision'));
  }

  const end = segments.at(-1);
  const strokes = segments.flatMap(s => s.strokes);
  const events = segments.flatMap(s => s.events);
  const services = strokes.filter(s => s.input[7]);
  const tosses = events.filter(e => e[1] === serve);
  const expected = ready.tick + (short && !tap ? holdTicks : 0) + 1;
  assert.deepEqual(services.map(s => s.tick), server ? [] : [expected], 'service command at ' + where);
  const swings = strokes.filter(s => s.input[6]);
  assert.deepEqual(swings.map(s => s.tick), swung ? [receive.tick + 1] : [], 'swing command at ' + where);
  if (swung) assert.equal(swings[0].input[3], 0, 'stale depth selection at ' + where);
  if (short) assert.ok(services[0].input[3] > 0 && services[0].input[5] > 0, 'short topspin');
  assert.deepEqual(tosses.map(e => e[2]), [server], 'toss at ' + where);
  if (!server) assert.ok(tosses[0][0] >= expected, 'toss before command');
  const contact = swung && end.events.some(([, kind, side]) => kind === paddle && side === 0);
  return { end, events, strokes, swung, contact };
}

function checkBoard(state, points, games, where) {
  const finished = state.last?.phase >= 3;
  const number = games[0] + games[1] + (finished ? 0 : 1);
  assert.equal(state.gameLabel, 'Game ' + String(number).padStart(2, '0'), where);
  assert.deepEqual(state.points, points.map(String), 'points at ' + where);
  assert.deepEqual(state.games, games.map(String), 'games at ' + where);
  assert.equal(state.spoken.length, 1, 'score announcement at ' + where);
  const score = 'Game ' + number + '. Player 1 ' + points[0] + ', Player 2 ' + points[1] +
    '. Games ' + games.join(' to ') + '.';
  assert.ok(state.spoken[0].startsWith(score), 'spoken score at ' + where);
}

async function play(page, advance, openingOnly = false) {
  const games = [0, 0], history = [], contacts = [0, 0];
  let points = [0, 0], opening, attempts = 0;
  let ready = await advance(0);
  assert.equal(ready.paused, false);
  for (let i = 0; i < 160; i++) {
    const total = points[0] + points[1];
    const turns = total < 20 ? Math.floor(total / 2) : total - 20;
    const server = (history.length + turns) % 2;
    const where = 'game ' + (history.length + 1) + ', ' + points.join('–') + ', tick ' + ready.tick;
    checkBoard(ready, points, games, where);
    assert.deepEqual(ready.serving, [server], where);
    assert.deepEqual(ready.winners, [], where);
    assert.equal(ready.cue, server ? '' : touch ? 'Tap Serve' : 'Serve · Space', where);
    const { end, events, strokes, swung, contact } = await rally(page, advance, ready, server, i, where);
    if (swung) attempts++;
    if (contact) contacts[server]++;
    if (i === 0) {
      // A return may clip the net and still land. Check the order of paddle
      // contacts and bounces together, including both halves of service.
      const sequence = events.filter(([, kind]) => [serve, paddle, table].includes(kind));
      assert.deepEqual(sequence.slice(0, 8).map(([, kind, side]) => [kind, side]), [
        [serve, 0], [paddle, 0], [table, 0], [table, 1],
        [paddle, 1], [table, 0], [paddle, 0], [table, 1],
      ], 'opening service and two returns');
      assert.ok(contact, 'missing opening drive');
      opening = { events, strokes };
    }

    // Derive the entire scoreboard independently from point decisions.
    const decisions = events.filter(e => e[1] === point || e[1] === letBall);
    assert.equal(decisions.length, 1, 'expected one decision at ' + where);
    const [[tick, kind, winner]] = decisions;
    if (kind === point) points[winner]++;
    const won = points[winner] >= 11 && points[winner] - points[1 - winner] >= 2;
    if (won) {
      games[winner]++;
      history.push(points);
    }
    const final = games[winner] === 3;
    const awards = [[tick, kind, winner]];
    if (won) awards.push([tick, game, winner]);
    if (final) awards.push([tick, match, winner]);
    assert.deepEqual(events.filter(e => e[1] >= point), awards, 'award order at ' + where);
    checkBoard(end, points, games, where);
    assert.deepEqual(end.winners, final ? [winner] : [], where);
    assert.equal(end.last.phase, final ? 4 : won ? 3 : 2, where);
    if (openingOnly || final) return { opening, games, history, attempts, contacts, decisions: i + 1, tick, winner };
    if (won) points = [0, 0];
    ready = await advance(tick + hz * (won ? 2 : 1) - end.tick);
    assert.equal(ready.firstReady, ready.tick, 'first ready tick after ' + where);
    assert.equal(ready.last.server, ready.serving[0], where);
    assert.deepEqual(ready.events, [], where);
    assert.deepEqual(ready.strokes, [], where);
  }
  assert.fail('match did not finish');
}

async function run() {
  const url = localURL(process.argv[2]);
  if (touch) assert.equal(new URL(url).searchParams.get('controlMode'), 'tap', 'use ?controlMode=tap with --touch');
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 }, hasTouch: touch });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', e => { if (e.type() === 'error') errors.push(e.text()); });
    const advance = await openCourt(page, url);
    const dialog = page.getByRole('dialog');
    const click = name => dialog.getByRole('button', { name, exact: true }).click();
    const returned = async () => {
      await dialog.waitFor({ state: 'hidden' });
      // Chromium can still target the closing dialog button until focus returns.
      // Keep simulation time stopped throughout the native focus transition.
      await page.locator('dialog :focus').waitFor({ state: 'detached' });
    };
    const first = await play(page, advance, true);
    await page.keyboard.press('Escape');
    await click('Restart match');
    await click('Keep playing');
    const paused = await advance(32);
    assert.ok(paused.paused);
    checkBoard(paused, first.winner === 0 ? [1, 0] : [0, 1], [0, 0], 'cancelled restart');
    await click('Restart match');
    await click('Restart match');
    await returned();

    const result = await play(page, advance);
    assert.ok(result.contacts.every(n => n > 0), 'expected returns on both players’ serves');
    assert.deepEqual(result.opening, first.opening, 'opening after Restart match');
    assert.equal(await dialog.getAttribute('aria-label'), 'Player ' + (result.winner + 1) + ' wins');
    if (process.env.QA_CAPTURE) await page.screenshot({ path: process.env.QA_CAPTURE + '.result.png' });
    await click('Play again');
    await returned();
    const replay = await play(page, advance, true);
    assert.deepEqual(replay.opening, first.opening, 'opening after Play again');
    await page.keyboard.press('Escape');
    await click('Match stats');
    assert.equal(await dialog.locator('.tt-result-row').count(), 0);
    const cells = await dialog.locator('tbody tr').first().locator('td').allTextContents();
    assert.deepEqual(cells, replay.winner === 0 ? ['1', '0'] : ['0', '1']);
    if (process.env.QA_CAPTURE) await page.screenshot({ path: process.env.QA_CAPTURE + '.rematch.png' });
    assert.deepEqual(errors, []);
    console.log(JSON.stringify(result));
  } finally {
    await browser.close();
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
