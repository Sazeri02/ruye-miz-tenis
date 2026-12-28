const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { PNG } = require('pngjs');
const { frameCheck } = require('./frame.cjs');

function localURL(target) {
  const url = new URL(target);
  assert.ok(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    && ['http:', 'https:'].includes(url.protocol), 'supply a local application URL');
  return url.href;
}

async function launch() {
  return chromium.launch({
    executablePath: process.env.QA_CHROMIUM || undefined,
    args: process.env.QA_SOFTWARE === '1' ? ['--enable-unsafe-swiftshader'] : []
  });
}

function watchFailures(page) {
  const failures = [];
  page.on('pageerror', e => failures.push(e.message));
  page.on('console', msg => {
    if (msg.location().url.endsWith('/favicon.ico') && msg.text().includes('404')) return;
    if (msg.type() === 'error' || /GL_INVALID|WebGL: CONTEXT_LOST|shader error/i.test(msg.text())) {
      failures.push(msg.text());
    }
  });
  page.on('response', response => {
    if (response.status() >= 400) failures.push(response.status() + ' ' + new URL(response.url()).pathname);
  });
  page.on('requestfailed', request => {
    failures.push(request.failure()?.errorText + ' ' + new URL(request.url()).pathname);
  });
  return failures;
}

async function checkPage(browser, target, viewport, interact) {
  const page = await browser.newPage({ viewport, deviceScaleFactor: 1 });
  const failures = watchFailures(page);
  try {
    await page.addInitScript(() => {
      const contexts = new WeakMap();
      const original = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function (...args) {
        const gl = original.apply(this, args);
        if (gl && args[0] === 'webgl2') contexts.set(this, gl);
        return gl;
      };
      window.__qaLiveGL = canvas => {
        const gl = contexts.get(canvas);
        return !!gl && !gl.isContextLost() && gl.drawingBufferWidth > 0 && gl.drawingBufferHeight > 0;
      };
    });
    await page.goto(localURL(target), { waitUntil: 'load', timeout: 30000 });
    await page.waitForFunction(() => [...document.querySelectorAll('canvas')].some(window.__qaLiveGL),
      null, { timeout: 15000 }).catch(cause => {
        throw new Error('No live WebGL2 canvas within 15 seconds', { cause });
      });
    if (interact) await interact(page);
    const bounds = await page.evaluate(() => {
      const boxes = [...document.querySelectorAll('canvas')].filter(window.__qaLiveGL)
        .map(c => c.getBoundingClientRect().toJSON());
      return boxes.sort((a, b) => b.width * b.height - a.width * a.height)[0];
    });
    assert.ok(bounds && bounds.width * bounds.height >= .4 * viewport.width * viewport.height,
      'playfield is missing or too small');
    assert.ok(bounds.left >= -1 && bounds.top >= -1 && bounds.right <= viewport.width + 1
      && bounds.bottom <= viewport.height + 1, 'playfield clipped');
    const frames = frameCheck();
    for (let n = 0; n < 4; n++) {
      await page.evaluate(() => new Promise(resolve => {
        const start = performance.now();
        function step(now) {
          if (now - start >= 110) resolve();
          else requestAnimationFrame(step);
        }
        requestAnimationFrame(step);
      }));
      const shot = await page.screenshot({ clip: bounds, scale: 'css', timeout: 10000 });
      frames.add(PNG.sync.read(shot));
    }
    assert.ok(await page.evaluate(() => [...document.querySelectorAll('canvas')].some(window.__qaLiveGL)),
      'lost WebGL context');
    assert.deepEqual(failures, [], 'runtime errors: ' + failures.join(', '));
    return { viewport, ...frames.result() };
  } catch (error) {
    if (failures.length) console.error('Runtime diagnostics', failures);
    throw error;
  } finally {
    await page.close();
  }
}

module.exports = { checkPage, localURL, launch, watchFailures };
