# QA and playtesting

## Reproduction

Run from the repository root with the project Node version. Browser dependencies are isolated from the production build.

```sh
npm ci
npm test -- tests/qa
npm run build
npm ci --prefix tests/qa
./tests/qa/node_modules/.bin/playwright install chromium
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

In a second terminal run the controls first, then the actual application.

```sh
node tests/qa/play.cjs http://127.0.0.1:5173/ --calibrate
node tests/qa/play.cjs http://127.0.0.1:5173/
```

For installed Chromium omit the browser download and export `QA_CHROMIUM=/usr/bin/chromium`. Use `QA_SOFTWARE=1` only for trusted local content on a headless machine. Software rasterization says nothing about physical GPU performance. Browser samples stay in memory. The runner accepts loopback URLs, sends Space and ArrowRight, and samples four frames. A visual pass alone does not establish that input reached the simulation.

## Acceptance matrix

| Area | Release criterion | Verification |
| --- | --- | --- |
| Delivery | Clean install, tests, build and release, no failed application resources or WebGL errors | CI and local browser |
| Visibility | Live WebGL2 surface covers ≥40% of viewport without clipping at 1280×720 and 844×390. Central 70% on each axis has luma p95−p05 ≥15 | Browser |
| Motion | At least two frame pairs with ≥0.02% of central pixels changing by ≥12 in an RGB channel across ≥2 screen tiles | Browser in active play |
| Replay | Repeated seed and inputs produce identical ordered snapshots and events at 240 Hz | Native and WASM comparison pending |
| Physics | Finite positions, normalized rotations, bounded contact speed, correct bounce and no tunnelling | Native scenarios pending |
| Competition | Legal serve and let outcomes, two-serve alternation, deuce, two-point margin, match end | Rules integration pending |
| Control | Keyboard and controller inputs register once per trigger, release on blur and disconnect | Input integration pending |
| Broadcast | Table, players and ball readable during rally, continuous tracking and no visible limb discontinuity | Projection and human review pending |
| Presentation | No HUD overlap, clipping or unreadable scores after resize, replay or match transition | Human review pending |

These are QA tolerances. No footage measurements have been used.

## Cycle 1 · Detecting false visual passes

Base `103eb869d8fc86d2c5a7467fe76f40621295b475`. Four Vitest tests and the frontend build passed.
Playwright with software Chromium measured a luma range of 84 on the Three.js calibration scene at both sizes, and rejected both deliberately blank and frozen scenes.
The actual root displayed the version string and failed the live canvas requirement after 15 seconds. This is expected on the initial toolchain seed. Next, exercise native replay and the rules interface against production candidates.

### Prospective integration findings

Applied each PR diff to a separate working copy of the base, without changing any remote branch.

* PR 1 at `e747aab` fails `g++ -std=c++17 tests/engine/clock.cpp` at clock.hpp line 14. Defaulted equality requires C++20. C++20 test passed. This is a consumer incompatibility even though the seed CMake target does not yet include that header.
* PR 2 at `e22478a` produces TS5097 at design/index.ts line 1 under `npm run build`. The project compiler disallows explicit .ts endings in imports.
* PR 3 at `9296229` declares synthetic timing evidence only. Real calibration remains unverified.
