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

## Sign convention and event timing

In the game's right-handed frame Y is up and angular velocity is in
radians per second. Let horizontal travel speed be `hypot(vx, vz)`.
Compute the top component as `(wx*vz - wz*vx) / hypot(vx, vz)`. Positive
means a downward Magnus component since the solver uses angular velocity
cross velocity. Motion parallel to the rotation axis contributes zero.
If horizontal speed is negligible the axis is undefined. Do not use the
sign of X spin alone when players reverse travel direction.

The observer stores the last completed tick before an event and the
first completed tick including the event. The physical instant lies
within this 4.17 ms bracket. Multi-event ticks are left unassigned.
The numbers below are medians in rad/s, across 120 trials per intent.
These represent modeled spin. The original counter-loop annotations
give spin magnitudes without a calibrated axis.

| Spin intent | Serve exit | After bounce 1 | After bounce 2 | Before reception | Return exit |
|---|---|---|---|---|---|
| −1 | +51.55 | +187.44 | +156.69 | +154.09 | +7.39 |
| 0 | +80.34 | +187.02 | +158.61 | +155.65 | +25.66 |
| +1 | +109.13 | +186.71 | +160.30 | +157.10 | +27.49 |

All 360 serve exits and all 360 pre-reception samples had a positive
top component. A −1 command reduced topspin without reversing its sign
in this grid. For the centred tap at seed zero, the −1 exit had
`vz = −5.974 m/s` and `wx = −50.669 rad/s`, which is positive topspin
in the travel frame. The same trial's return exit was −8.82 rad/s.
Review actual blade-relative slip before assigning a backspin animation
or inferring incoming spin from the opponent's command.
