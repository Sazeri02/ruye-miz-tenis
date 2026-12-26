# Return placement after a controlled serve

The measurements here describe the game. No serve success rate or
signed spin measurement was inferred from footage. We tested base
0b0176b with native/engine a7753ba and native/ai plus src/ai 32eb579.
The two additions were staged in a separate working copy.

Run after `npm run release` with the integrated engine and opponent.
Keep the individual traces outside the checkout.

```sh
node --test tools/reference/check-service.mjs
node tools/reference/service.mjs > "$PRIVATE/serves.json"
```

The sampler uses the exported 240 Hz WASM packet and resets for each
trial. Seeds 0 through 14 in steps of two start with the near player.
A single serve command at tick 29 reproduces the keyboard test's release
tick. No more inputs follow. This isolates reception from a subsequent
chosen swing. The stationary near blade can still touch the ball.

The 45 input combinations use 0, 180 or 360 ms equivalent hold, centre
or one of four digital directions, and −1, 0 or +1 spin intent. This
covers three charge levels per direction with normal depth-power coupling.
All 360 trials produced the two service bounces and a receiver paddle hit.
The outcome records the first subsequent non-net event. A table hit on
the sender's half counts as landed. A blade touch before the bounce
is ambiguous and classified separately.

| Direction | Trials | Landed | Receiver's half | Floor first | Blade before bounce |
|---|---|---|---|---|---|
| Short | 72 | 7 | 64 | 1 | 0 |
| Centre or lateral | 216 | 153 | 56 | 6 | 1 |
| Deep | 72 | 28 | 0 | 43 | 1 |

Short and deep inputs change both service depth and power. Median far
bounce Z was −0.659 m for short commands and −1.055 m for deep commands.
The receiver made contact in every case. The measured problem concerns
return placement. The evenly weighted grid is a diagnostic and cannot
estimate the success rate of typical human players.
