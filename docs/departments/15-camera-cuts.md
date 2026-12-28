# Point and replay cuts

The live director keeps the landing in the master for 48 ticks after a point
and 132 after a game or match. The first ready or rally frame cancels the
reaction. The player view stays on its existing mount.

For [host-controlled replay](15-broadcast.md#integration), the two outer
shots get at least 200 ms when present. A shorter remainder that fits within
200 ms at insert speed stays in the contact shot. Point highlights also hold
the last rally sample for 160 ms before the exclusive end of the clip. These
are editorial choices. The [reference observations](../reference/observations.json)
do not establish cut durations.

## Production captures

These Chromium screenshots show the release entry page before the change
(`8f98c20`) and after it. Each run used a fresh profile and a Space serve in
Exhibition. The browser clock advanced four engine ticks per display frame.
The capture waited for the canvas to present the requested tick.

| Moment | Before | After |
| --- | --- | --- |
| First point graphic at 800 × 450. Look just above the score. | ![Score covers the landing](15-camera-cuts/landing-before.jpg) | ![Ball clears the top of the score](15-camera-cuts/landing-after.jpg) |
| 96 ticks later at 390 × 844. Look at the winner’s playing hand. | <img width="195" src="15-camera-cuts/reaction-before.jpg" alt="Paddle and hand cropped at the left edge"> | <img width="195" src="15-camera-cuts/reaction-after.jpg" alt="Winner, blade and grip above the table"> |

## Repeating the checks

After `npm run release`, use the native fixtures to inspect the cut on either
side of the 48-tick boundary and scan a replay at 30 Hz. Set `CAPTURE` to a
writable path prefix to save the rendered frames.

```sh
ROUTINE=1 node tests/broadcast/flight.mjs
ROUTINE=1 VIEW=court WIDTH=630 node tests/broadcast/flight.mjs
HIGH=1 SMALL=1 LARGE=1 SCAN=1 node tests/broadcast/replay.mjs
WIDE=1 PORTRAIT=1 SCAN=1 node tests/broadcast/replay.mjs
```

The replay fixture checks the ball centre against the score rectangle and
casts rays against the animated players. The table and blade are outside
that ray test. Replay remains opt-in through the host API.
