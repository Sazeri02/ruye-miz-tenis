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
