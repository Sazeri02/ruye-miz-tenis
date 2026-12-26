# Analog short service checks

Use an integrated checkout after `npm run release`. Redirection keeps
per-event traces outside the repository. The results describe a
simulated controller, with no physical hardware latency measurement.

```sh
node tools/reference/analog.mjs > "$PRIVATE/analog.jsonl"
```

The standard gamepad reader samples neutral, serve down, serve up and
neutral. It uses button 5, right stick angle from down (positive toward
the right) and one of triggers 6 or 7. A virtual pad supplies raw
values to the actual controls module. The released command then runs
through the production WASM bridge. Hold affects charge. The first grid
uses command tick 29 throughout, as in the digital service study.

Use five angles from −45° to +45°, three stick radii from 0.8 to 1,
trigger differences −1, −0.55, 0, +0.55, +1 and holds 20, 80, 140 and
260 ms. This gives 300 distinct commands, each exercised with seeds
16, 18, 20 and 22. These are new seeds relative to the digital grid.
The grid deliberately emphasizes short commands. Counts do not estimate
a player population or sample real service frequencies.

At a079f7d the receiver landed 61 of 1,200 returns after any net touch.
With native/engine 616ac6f and native/ai plus src/ai 5e761b6 added, it
landed 1,185. All 15 unsuccessful cases in that combination had a full
stick deflection and 20 ms hold. Twelve occurred for seed 16, three for
18. The grid cannot isolate which component caused the improvement.

## Charge and submission time

Use `--timed` to submit the mapped command on the first simulation tick
after 120 ms plus the hold. The four ticks are 34, 49, 63 and 92 on
this idealized clock. The combined candidate retained every outcome,
actor, event kind and event tick relative to submission across all
1,200 retimed cases. Some floating values changed. The largest absolute
single-coordinate difference at an event was 1.07 micrometres rounded up.

```sh
node --test tools/reference/check-analog.mjs
node tools/reference/exchange.mjs pad > "$PRIVATE/pad.json"
node tools/reference/service.mjs --verify "$PRIVATE/pad.json"
```

The Chromium driver supplies a virtual standard controller using the
browser gamepad API. It points the stick diagonally toward a short
right-hand target, sets left trigger pressure to 0.55 and holds the
serve bumper for 20 ms. This is a separate seed-zero check. On the
combined build it submitted at tick 34 with aim (+0.88,+0.88), power
0.189696 and spin −0.526316 after the trigger dead zone. All eight
events matched the release WASM point with zero position difference.
