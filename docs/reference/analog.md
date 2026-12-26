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
