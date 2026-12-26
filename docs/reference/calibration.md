# Calibration observations

The coordinating studio workspace decoded the four originals and supplied the
metadata below. This department checked the arithmetic independently. Local access
did not permit a second decode. Values describe the supplied edits. Frame counts
and average rates alone cannot establish cadence or prove an uninterrupted rally.

| View | Size confirmed here by report | Frames | Encoded fps | Duration (s) | Capture marking (fps) |
|---|---|---:|---:|---:|---:|
| Cool court | 640 × 360 | 79,157 | 25 | 3,166.28 | — |
| Warm court | 640 × 360 | 46,998 | 25 | 1,879.92 | — |
| Counter-loop | 640 × 360 | 1,307 | 29.97 | 43.61 | 1,500 |
| Impact montage | 640 × 360 | 5,398 | 30 | 179.93 | 5,000 |

Run `python -B tools/reference/scenario.py` to audit the [numeric record](observations.json).
Nominal duration agrees with the reported centisecond duration within 5 ms in
each case. This is a consistency check. The marked capture rates are claims from
the edits. Never scale an entire montage or interpret caption intervals as
physical contact times.

## Broadcast direction

Both match edits show a high broadside view with both athletes in frame,
the table centred and an official behind the middle of the net. Preserve full
body clearance through the rally. Keep a compact lower-left score area clear
of footwork. Review a three-quarter down-table or low wide angle on replays
and reserve tight portraits for breaks. The two lighting references differ.
One has a blue tabletop, cool blue edge lighting and a dark audience. The other
has a charcoal tabletop, red trim and a warmer audience. Use these as separate
comparison cases. Exact hues, exposure, lens and shot durations remain unmeasured.

## One annotated backhand counter-loop

The video author reports these values on screen. The studio has not independently
measured them. Use them as one diagnostic scenario. Neither the angle convention
nor the spin axes have been resolved. Preserve signs only in the source columns.

| Phase | Caption window (s) | Angle shown | Speed (m/s) | Spin (rpm) | Angular speed (rad/s) | Equatorial speed (m/s) |
|---|---|---:|---:|---:|---:|---:|
| Before contact | 10–15 | −17.3° | 5.2 | 3,605 | 377.51 | 7.55 |
| After contact | 20–32 | −8.9° | 17.33 | 6,437 | 674.08 | 13.48 |

The second window also reports a racket face angle of −65°, path angle of −27.9°
and speed of 14.2 m/s. The point on the racket used to measure speed is unknown.

Using a 20 mm radius and ω = 2π × rpm / 60, the magnitude ratio Rω / speed
drops from 1.452 to 0.778 despite rising angular speed. Compare both translation
and rotation. Do not derive a restitution or friction coefficient from these
magnitudes, assign a spin axis, or interpret the reported angles as engine Euler
angles. Ball–paddle slip also requires a contact normal and the velocity at the
contact point.

## Engine and paddle regression

At constant annotated magnitudes, travel per 240 Hz tick is 21.67 mm before
and 72.21 mm after contact. Angular displacement is 90.125° and 160.925°.
The corresponding intervals at the marked 1,500 Hz would cover 3.47 mm and
11.55 mm per sample. Those are sampling scales, with no claim that the edit
preserves every captured frame.

For a **synthetic** swept-contact test, put a 20 mm sphere at signed distance
+40.4167 mm from a paddle plane. Move the sphere and plane directly toward
each other at 5.2 and 14.2 m/s without gravity. The free endpoint is −40.4167 mm
after one tick, outside the contact band just as the start was. First touch
occurs at 1.0524055 ms. Detect it once, then resolve the remaining substep.
The normal alignment is chosen to expose missed collisions. The observed shot
does not establish this alignment or a rebound for this test.

## Timing and movement

The coordinator inspected every frame in three 25 fps windows. Frame numbers
below are local to the window and start at zero. Use screen side only as an
image-space label. Neither player index nor handedness follows from it.

In the 80-frame cool-court sample (2819.00–2822.16 s), the first visible stroke
was reported near local frame 13. We added one frame on either side of this
single approximate mark. The other three windows are the reported visible
phases. Ball occlusion and 40 ms sampling prevent precise impact timing.

| Screen side | Local frames | Since window start (s) | Since prior phase (s) | 240 Hz envelope |
|---|---:|---:|---:|---:|
| Left | 12–14 | 0.48–0.56 | — | — |
| Right | 29–31 | 1.16–1.24 | 0.60–0.76 | 144–183 |
| Left | 39–42 | 1.56–1.68 | 0.32–0.52 | 76–125 |
| Right | 51–54 | 2.04–2.16 | 0.36–0.60 | 86–144 |

For AI and controls, exercise the three successive midpoint spacings of 680,
420 and 480 ms as a single response-time stress case. The wider intervals above
describe phase uncertainty. Do not set a fixed reaction delay from this sample.

For biomechanics and animation, compare the right athlete's lateral retreat and
crossover with the left athlete's shorter shuffle. The retreat lowers the hips
before a wide bent-knee plant, a torso-led stroke and recovery. The opposite
side leans forward, counters in a broad swing and recovers the arm quickly.
Both relax upright around frame 60, about 240–360 ms after the final visible
stroke window. This is an end-of-rally cue. Joint angles are unmeasured.

The warm court's low wide replay (599.20–601.56 s, 60 frames) shows a broad
asymmetric stance, split step, rapid lateral reset and planted feet with trunk
rotation and weight transfer. Playback speed is unknown. Use the pose sequence
only. A separate close-table sample (1500.20–1501.36 s, 30 frames) shows compact
reach, small in-and-out steps, forward lean and recovery. Preserve this contrast
when selecting footwork based on available space.
