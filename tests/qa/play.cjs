const assert = require('node:assert/strict');
const { launch, checkPage, localURL } = require('./browser.cjs');

async function play(page) {
  await page.keyboard.press('Space');
  await page.keyboard.down('ArrowRight');
  try {
    await page.evaluate(() => new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  } finally {
    await page.keyboard.up('ArrowRight');
  }
}

async function run() {
  const [target, option] = process.argv.slice(2);
  const url = localURL(target);
  const calibration = option === '--calibrate';
  const route = calibration ? new URL('/tests/qa/fixture.html', url).href : url;
  const browser = await launch();
  try {
    for (const [width, height] of [[1280, 720], [844, 390]]) {
      const result = await checkPage(browser, route, { width, height }, play);
      console.log(JSON.stringify({ calibration, ...result }));
    }
    if (calibration) {
      for (const mode of ['blank', 'frozen']) {
        await assert.rejects(checkPage(browser, route + '?mode=' + mode,
          { width: 640, height: 360 }, play), new RegExp(mode));
        console.log('Correctly rejected ' + mode);
      }
    }
  } finally {
    await browser.close();
  }
}
run().catch(e => { console.error(e); process.exitCode = 1; });
