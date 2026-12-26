# Inspect visible recovery during a keyboard rally

Use an integrated checkout with both animation rigs, controls, engine and
opponent. Run after `npm ci` and `npm run wasm`. Keep the trace private.

```sh
node tools/reference/exchange.mjs > "$PRIVATE/exchange.json"
```

The driver opens the actual game through a development server on loopback.
It installs a read-only observer in memory after the paddle module and
advances Chromium's clock in 20 ms increments. It taps Space at 120 ms
and J at 1720 and 2560 ms. Input, AI, physics and animation run through
the normal app loop. Timing is simulated and does not measure real frame
rate. If the app installation order changes, review the observer attachment.

On the [staged integration](screen.md) the commands reached the input
hook at ticks 28, 412 and 614. Two runs produced contacts at ticks
124, 335, 438, 541, 632 and 741, ending with a net touch at 787 and a point
at 810. Post-service alternating gaps were 429, 429, 379 and 454 ms.
These specific times describe a test case. Later revisions can alter
the rally even if all three inputs are unchanged.

Run `python -B tools/reference/recovery.py "$PRIVATE/exchange.json"`.
The observer runs just before the presenter. Each update reads the last
published canvas tick. A tick confirmed by a later update counts once.
Unconfirmed updates, including the final one, do not count. This is an
application presentation marker. It cannot establish GPU scanout time.

One 193-update run confirmed 96 distinct presentations. The first shown
poses at or after contact followed the event by 0, 1, 3, 1, 1 and 7 ticks.
On the sixth hit the first such pose was already in follow-through.
Presentation counts depend on GPU availability. The two overlapping
four-hit windows after service required 121.25 and 108.75 ms of symmetric
expansion for one [shared offset](comparison.md) against the observed
stroke phases. The earliest observed live interval is longer than any of
these four in-game gaps. This sample does not establish a required change
to physical ball speed.

## Contact phase reversal

For each player, the analysis searches the 15 ticks before physical
contact for follow-through, then contact within 15 ticks at or after it.
The 62.5 ms radius is a local diagnostic, shorter than any observed
inter-hit interval. It does not define a legitimate contact duration.
The two fields `updated` and `submitted` separate the animation clock from
confirmed presentations. Absence of a sampled reversal may mean a frame
was skipped.

With J at 412 the motion system predicted 430. In the first staged test
the physical contact arrived eight ticks later at 438. Follow-through
at 436 and the renewed contact cue at 441 were both submitted. These are
animation stage labels. They cannot prove a visible joint discontinuity.

A second staging used architecture 1d85306, engine 82f5164, AI 993d3d4,
animation da1f829, characters 72cdf5e, broadcast c7b7544, arena 72f9001
and lighting b48edcf. It passed both release viewports, pause and reset,
and native/WASM parity over 2,400 ticks with 23 events, three points
and zero peak difference. The first four physical contacts matched.
The return after 541 missed the table and the point ended at 676.
The updated phase reversal recurred but 441 was absent among 113 confirmed
presentations. For animation review, test how predicted motion blends
through a delayed hit. Keep physical contact timing authoritative.

## Check the bones and paddle directly

Within ±15 ticks of each physical hit, the observer measures world positions
at animation updates. It compares the right hand joint with a point 130 mm
below the paddle centre in blade-local coordinates. `foot_path_mm` sums
three-dimensional joint displacements separately per foot. It cannot
determine sole contact or weight transfer. Speeds are maxima of straight
displacements divided by the actual interval. They may miss peaks between
samples. The times below concern the second staging.

| Hit tick | Blade m/s | Hand m/s | Elbow m/s | Hip height range mm | Left / right foot paths mm |
|---|---|---|---|---|---|
| 124 | 3.67 | 3.67 | 2.81 | 42.1 | <0.1 / <0.1 |
| 335 | 4.03 | 3.96 | 5.03 | 49.9 | <0.1 / <0.1 |
| 438 | 3.00 | 2.83 | 2.61 | 40.1 | <0.1 / <0.1 |
| 541 | 8.87 | 8.87 | 7.18 | 53.4 | 68.6 / 101.4 |

Grip alignment error remained below 0.01 mm in all four windows. Across
the stage reversal at 436–441 the blade moved 46.4 mm and the hand moved
45.4 mm. Blade Z progressed from 1.358 m at 432 to 1.322 m at 436 and
1.280 m at 441. This sample shows uninterrupted forward travel through
the cue change. Inspect the recovery before changing animation timing.
The 14.2 m/s annotated counter-loop describes a different shot, so it
provides no speed target for this short block.

## Preserve ambiguous physical events

`node tools/reference/exchange.mjs block` uses U at 1720 ms and J at
2600 ms. On the second staging, two runs yielded the same contacts at 124,
335, 439, 550, 642 and 643. The last two are physical paddle events for
the same player, one tick apart. A table bounce and point followed at 718.
The pair alone cannot establish separate intentional strokes or a rule
violation. Retain the observations for blade inspection. Exclude both
endpoints and every overlapping comparison from cadence estimates.
The two retained gaps are 104 and 111 ticks. No complete four-hit
comparison survives. No rule or score decisions come from this tool.
