# Measure a rendered sideline shot

Keep captures outside the checkout. After running an integrated browser build
on the blue court, pass an ordered set of local PNGs to the offline tool.

```sh
python -B tools/reference/screen.py "$PRIVATE/serve.png" "$PRIVATE/retreat.png"
```

Output contains numeric estimates or rejection states in input order.
This detector assumes a roughly centred, blue, long-edge horizontal surface
on a landscape viewport. It closes small gaps from the net and centre stripe.
Other camera views and other palettes are outside its scope.

The detector locates a region by paint, then recovers the pale boundary.
It discards small disconnected objects and estimates the longest span of
rows with broad coverage. Fitted side edges extrapolated to the bottom
give near-edge width. `width` and `center` use fractions of the viewport
width. `top` and `bottom` use fractions of viewport height from the top.

Both sides must taper toward the far edge. `far_width` estimates that
edge separately. The default acceptance window allows 0.8–16% inward
shift on either side, differing by no more than four percentage points.
These are detector limits for the game's sideline camera. A valid overhead
or heavily offset view can fail this check.

## Drive the release through Chromium

Run from the checkout root after `npm ci` and `npm run release`. Set
`CHROME` if Chromium is installed elsewhere. Choose an existing private
parent directory outside the checkout. The child directory must be new.

```sh
node tools/reference/capture.mjs "$PRIVATE/retreat"
python -B tools/reference/screen.py "$PRIVATE"/retreat/frame-*.png
```

The driver opens the 800 × 450 low quality route on loopback. It uses
Space to serve, holds S to retreat, then releases. It records six screenshots
and a local manifest under a controlled browser clock in 60 ms steps.
This samples game time. It cannot measure real-time frame rate or input
latency. Keep images and manifests private. The driver does not inject
game modules or require changes to the release.

Pass the manifest for interval averages in viewport widths per second.

```sh
python -B tools/reference/screen.py --sequence "$PRIVATE/retreat/frames.json"
```

The timeline follows the last presented canvas tick at 240 Hz. The engine
can advance between presentations. `lag_ticks` records the difference
at capture time. `width_rate` uses the two presented ticks. Negative values
indicate widening coverage. `width_change` is final minus initial table
width. `max_center_error` is the greatest absolute horizontal offset from
the viewport midpoint. A missing, ambiguous or unsupported view stops
measurement. Duplicate presentation times, invalid paths and resolution
changes invalidate a sequence.

## Integration observations

At base cf14115 the browser passed the entry smoke test but displayed the
fallback court. All six samples correctly returned missing. A separate
working copy overlaid the sources below on that base for an integrated
test, using the same app entry and Emscripten 4.0.10 release build.

| Component | Revision |
|---|---|
| Engine | e7eff58 |
| Opponent | 84634f1 |
| Animation | f27b800 |
| Characters | b2f6355 |
| Broadcast | 2d26989 |
| Arena | 9667abd |
| Lighting | 8448c52 |

In Chromium, the integrated ready view at 800 × 450 measured 31.57%
near width and vertical bounds 52.9–67.1%. Those match the coarse
[reviewed composition](observations.json). Both players, official and
lower-left score remained visible at the sampled steps. A sustained retreat
reduced the near width to 22.29%. The largest centre deviation was 0.10 px
rounded up to the next tenth. The steepest sampled change was −12.65
percentage points per second from presented ticks 388 to 446. Three of six
engine ticks ran 14–15 ticks ahead of the canvas. Using engine time for
that interval would give −10.19 points per second. Neither rate measures
peak motion, and this small sample cannot rule out jitter between frames.

Separate instrumented development runs used the same staged modules and
keyboard input. We sampled the camera projection, player and paddle
positions during 35 rally updates per run. A 0.59 m player depth range
kept vertical field of view at 21.44°. A 3.26 m depth range with 3.37 m
paddle depth range increased it to 29.86°. Projected table width dropped
from 31.50% to 22.36%. This large retreat exercises the camera limits.
There is no measured target field of view for that distance in the source.

The short run served at tick 160 and received at 360. The sustained run
served at 176 and received at 371. These first-to-second paddle gaps of
833 and 813 ms include both service bounces. Neither run reached a third
contact. Use [alternating live exchanges](comparison.md) for cadence.
To assess recovery, check planted feet, hip rotation, paddle follow-through
and return to ready across those later contacts. A root path alone cannot
establish weight transfer.
