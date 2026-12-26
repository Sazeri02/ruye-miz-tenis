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
