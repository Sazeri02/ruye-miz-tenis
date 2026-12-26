# 18 · Game design

Use `node --test src/design/tests/*.test.mjs` with Node 24. Tests exercise the public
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
