// Integrated camera, venue, materials and HDR presenter. No image fixtures.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { rejectContactOnce } from './reject-contact.mjs';

const server = await createServer({ server: { host: '127.0.0.1', port: 5253 } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({
    executablePath: process.env.CHROME || '/usr/bin/chromium',
    args: ['--enable-unsafe-swiftshader'],
  });
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const fixture = server.resolvedUrls.local[0] + 'tests/render/?studio&shot=broadside&render=high';
  await page.addInitScript(rejectContactOnce);
  await page.goto(fixture);
  await page.waitForSelector('canvas[data-report]', { timeout: 90000 });
  await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').find(r => r.name.includes('/tests/render/fixture.ts')).name;
    const { lensProbe } = await import(url);
    const { BroadcastRig } = await import('/src/broadcast/camera.ts');
    const gl = document.querySelector('canvas').getContext('webgl2');
    const frames = new Map();
    let tick = 0;
    window.sample = ({ name, reference, yaw = 0, pitch = 0, shot = 'sideline', still, ...options }) => {
      const frame = lensProbe(tick += 4, (camera, ball) => {
        new BroadcastRig(1, camera).frame({ shot, impact: ball, ball, relativeTime: 0 }, 16 / 9);
        camera.rotateY(yaw);
        camera.rotateX(pitch);
      }, options, still);
      const { width, height, x, y, radius, calls, accumulated, hdr, targetBytes } = frame;
      const data = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, data);
      if (gl.getError()) throw Error('WebGL readback failed');
      const previous = frames.get(reference);
      if (reference && previous?.length !== data.length) throw Error('Invalid reference');
      frames.set(name, data);
      let changed = 0, peak = 0, ballDelta = 0, ballPeak = 0, dx = 0, dy = 0;
      if (previous) {
        for (let i = 0; i < data.length; i += 4) {
          const delta = Math.max(Math.abs(previous[i] - data[i]), Math.abs(previous[i + 1] - data[i + 1]),
            Math.abs(previous[i + 2] - data[i + 2]));
          if (i % (4 * width)) dx += Math.abs(data[i + 1] - data[i - 3]);
          if (i >= 4 * width) dy += Math.abs(data[i + 1] - data[i + 1 - 4 * width]);
          if (delta) changed++;
          peak = Math.max(peak, delta);
          if (Math.hypot(i / 4 % width + .5 - x, Math.floor(i / 4 / width) + .5 - y) <= radius + 1) {
            ballDelta = Math.max(ballDelta, delta);
            ballPeak = Math.max(ballPeak, data[i + 1]);
          }
        }
      }
      return { name, changed, peak, ballDelta, ballPeak, dx, dy, hdr, accumulated, calls, targetBytes };
    };
  });
  const results = {};
  for (const spec of [
    { name: 'off', broadcastLens: false },
    { name: 'fixed', reference: 'off', broadcastLens: true },
    { name: 'lead', yaw: .01 },
    { name: 'pan', reference: 'fixed' },
    { name: 'stop', reference: 'fixed' },
    { name: 'tiltLead', pitch: .01 },
    { name: 'tilt', reference: 'fixed' },
    { name: 'insertOff', shot: 'contact', broadcastLens: false },
    { name: 'insert', shot: 'contact', broadcastLens: true, reference: 'insertOff' },
    { name: 'cut', reference: 'fixed' },
    { name: 'reducedLead', yaw: .01 },
    { name: 'reduced', reference: 'fixed' },
    { name: 'scaledOff', broadcastLens: false, resolutionScale: .8 },
    { name: 'scaled', reference: 'scaledOff', broadcastLens: true },
    { name: 'stillOff', still: true, broadcastLens: false },
    { name: 'still', reference: 'stillOff', still: true, broadcastLens: true },
    { name: 'medium', tier: 'medium' },
    { name: 'mediumOff', reference: 'medium', broadcastLens: false },
    { name: 'low', tier: 'low', broadcastLens: true },
    { name: 'lowOff', reference: 'low', broadcastLens: false },
  ]) {
    if (spec.name === 'reducedLead') await page.emulateMedia({ reducedMotion: 'reduce' });
    const row = await page.evaluate(spec => window.sample(spec), spec);
    results[spec.name] = row;
    if (process.env.CAPTURE && !spec.name.endsWith('Lead')) await page.screenshot({ path: process.env.CAPTURE + spec.name + '.png' });
  }
  console.table(Object.values(results));
  const { off, fixed, pan, tilt, insert, stop, cut, reduced, scaled, still, medium, mediumOff, low, lowOff } = results;
  assert.equal(fixed.calls, off.calls);
  assert.equal(fixed.targetBytes, off.targetBytes);
  assert.equal(still.accumulated, 8);
  // On the same final image, pans should lower horizontal contrast and
  // tilts should lower vertical contrast. Measure green-channel gradients.
  assert.ok(pan.dx < tilt.dx && pan.dy > tilt.dy);
  for (const frame of [fixed, scaled, pan, tilt, insert, still]) {
    assert.ok(frame.hdr && frame.changed > 500, frame.name);
    assert.ok(frame.ballPeak > 190 && frame.ballDelta === 0, frame.name);
  }
  for (const frame of [stop, cut, reduced, mediumOff, lowOff]) assert.equal(frame.changed, 0, frame.name);
  for (const frame of [low, medium]) {
    assert.equal(frame.hdr, false);
    assert.equal(frame.targetBytes, 0);
  }
  // Losing the optional depth resolve with AO off should leave HDR intact.
  await page.goto(fixture + '&fault=no-depth');
  await page.waitForSelector('canvas[data-report]', { timeout: 90000 });
  const fallback = await page.evaluate(async () => {
    const url = performance.getEntriesByType('resource').find(r => r.name.includes('/tests/render/fixture.ts')).name;
    const { lensProbe } = await import(url);
    const { BroadcastRig } = await import('/src/broadcast/camera.ts');
    return lensProbe(0, camera => new BroadcastRig(1, camera).frame({ shot: 'sideline' }, 16 / 9), {});
  });
  assert.ok(fallback.hdr && fallback.fallback === 'no-depth' && fallback.occlusion === 0);
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await server.close();
}
