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
