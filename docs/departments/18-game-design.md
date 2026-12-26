# 18 · Game design

Use `npm test -- tests/design` and `npm run build` after npm ci. Tests exercise the public
`src/design/index.ts` entry point. The department does not change physics, score or bindings.

## 1 · Establish tradeoffs

A single best stroke would make positioning irrelevant. The shot review now contrasts pressure
with preparation, height, placement margin and time to recover. Four independent AI presets
and sanitized settings keep difficulty separate from live guidance.

Four tests passed against the initial repository at bf60b5b. A synthetic grid of 14,858
opportunities selected contain 10,015 times, drive 3,962 and finish 881. Each exceeded
the 500-case minimum. Added preparation never raised risk. This grid includes impossible
or desperate contacts and does not estimate real shot frequency. The baseline had no game
entry point yet. Next, score bounded practice blocks against engine-reported outcomes.

## 2 · Make the module usable through the studio contract

The first revision (e22478a) lacked the new entry hook. Aligned to 103eb86,
moved tests to Vitest, and attached a three-drill observer to studio events.
Ten playable feeds close each block. A let cancels the feed, a net clip stays live,
and a double bounce counts once. A left-handed player starts on the mirrored corner.

All 11 Vitest tests and the production build passed. A Chromium check on the Vite
root page dynamically imported the module, used its real DOM root and delivered
30 scripted on-target returns. Each drill scored 10/10. No page errors. The app
itself still only shows the startup banner, so this is an adapter check, not a
live engine run. Next, close the gap between a block result and a coaching plan.

## 3 · Reward repeatable skill

At 915365f a single ten-ball result disappeared at the next block. Added separate
records per drill and difficulty, two-pass mastery and error-specific reviews.
All 14 tests, production build and the 30-return Chromium adapter check passed.
A 7/6/8/7/3 depth sequence promoted only on the fourth block and kept its
8/10 best after a setback. Six consecutive perfect blocks recommended match play.
Dropping a nine-attempt block awarded zero completions. Next, measure performance
under match pressure without intervening during the point.

## 4 · Measure match performance

At 0025758 match events had no review path. Added a bounded 32-point window,
server splits, evidence-based drill selection and a guarded next-level suggestion.
A test initially counted one missed return on a feed with no table bounce. Sharing
the practice return observer fixed that result to zero. A 14/20 sample suggested
no change and 20/20 suggested one step. A 100-point trace retained only the final
32. All 19 tests, build and three-drill browser fixture passed. Next, quantify
false recommendations from repeated sampling and refine advice timing.
