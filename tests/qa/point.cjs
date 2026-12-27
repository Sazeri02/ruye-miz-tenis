// One real browser point, using the game's controller polling and scoring UI.
const assert = require('node:assert/strict');
const { localURL, launch } = require('./browser.cjs');
const { observe } = require('./inputs.cjs');

async function run() {
  const url = localURL(process.argv[2]);
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await observe(page);
    await page.goto(url);
    await page.bringToFront();
    const board = page.getByRole('region', { name: 'Scoreboard' });
    await board.waitFor({ state: 'visible' });
    await page.waitForFunction(() => window.__qa.log.length > 0);
    const opening = await page.evaluate(() => window.__qa.log.at(-1));
    assert.deepEqual(opening.score, [0, 0]);
    assert.equal(opening.server, 0, 'requires near-player opening service');
    assert.equal(opening.phase, 0, 'expected ready state');
    const labels = () => board.locator('.tt-points').allTextContents();
    assert.deepEqual(await labels(), ['0', '0']);
    // The other live region handles late-service feedback independently.
    const spokenScore = board.getByRole('status').filter({ hasText: /^Game \d+\./ });
    const previousAnnouncement = await spokenScore.textContent();

    // The virtual bumper is held for at least one actual simulation sample.
    const bumper = pressed => page.evaluate(down => {
      const pad = window.__qa.pad;
      pad.buttons[5] = { pressed: down, value: +down };
      pad.timestamp = performance.now();
    }, pressed);
    await bumper(true);
    await page.waitForFunction(() => window.__qa.log.at(-1).input[4] > 0);
    await bumper(false);
    await page.waitForFunction(() => window.__qa.log.some(row => row.phase === 1));
    await page.waitForFunction(() => window.__qa.log.some(row => row.score[0] + row.score[1] > 0),
      null, { timeout: 120000 });
    const rows = await page.evaluate(() => window.__qa.log);
    const point = rows.find(row => row.score[0] + row.score[1] > 0);
    assert.ok(point);
    const rally = rows.filter(row => row.tick > opening.tick && row.tick <= point.tick);
    assert.equal(rally.filter(row => row.input[7]).length, 1);
    assert.equal(rally.filter(row => row.input[6]).length, 0);
    for (let i = 0; i < rally.length; i++) {
      const row = rally[i];
      assert.equal(row.tick, opening.tick + i + 1, 'dropped simulation tick');
      assert.ok(row.ball.every(Number.isFinite), 'invalid ball position');
      assert.ok(row.events.every(event => event[0] === row.tick), 'event delivered on wrong tick');
    }
    const events = rally.flatMap(row => row.events);
    const hits = kind => events.filter(event => event[1] === kind);
    const scorer = point.score.indexOf(1);
    assert.ok(scorer >= 0);
    assert.deepEqual(hits(5), [[point.tick, 5, scorer]], 'point event disagrees with engine score');
    assert.equal(hits(4).length, 1, 'serve event count');
    assert.ok(hits(0).length >= 1, 'paddle never made contact');
    assert.deepEqual(hits(1).slice(0, 2).map(event => event[2]), [0, 1], 'service landing order');
    assert.deepEqual(await labels(), point.score.map(String));
    const announcement = await spokenScore.textContent();
    assert.ok(announcement.includes('Player 1 ' + point.score[0] + ', Player 2 ' + point.score[1] + '.'));
    assert.notEqual(announcement, previousAnnouncement);
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({ pointTick: point.tick, score: point.score, events,
      serveTicks: rally.filter(row => row.input[7]).map(row => row.tick) }));
  } finally {
    await browser.close();
  }
}

run().catch(error => { console.error(error); process.exitCode = 1; });
