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
