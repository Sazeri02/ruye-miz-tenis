# 17 · Reflections from the stands

## 1 · Path geometry

The old room always started at 13.33 ms at 48 kHz. Compare with an
image-source approximation using the 8.4 by 15.4 m floor, 2.15 m
setback to the front risers, and a four-metre microphone radius. Across
12 contacts and orientations that fixed delay missed the predicted
first return by 6.71 ms on average and 16.41 ms at worst. Model the two
shortest paths for impacts. The browser difference render delivered
29.729, 13.188 and 13.000 ms versus 29.739, 13.193 and 13.014 ms
predicted for one strike from three angles. This tests internal
geometry, not measured venue acoustics. All 57 audio checks, build
and a production player-view exchange passed. The sideline return
had 1.4 dB more relative treble than the direct path. Next soften
the returning attack.

## 2 · Absorption

In a Chromium subtraction render the reflected field's 3–8 kHz to
300–1500 Hz energy ratio was −4.6, −4.2 and −4.2 dB against dry
plus diffuse values of −4.2, −5.6 and −5.1. Filter only the image
paths with a 2950 Hz low pass. The return measured −10.2, −9.8 and
−9.8 dB after filtering. First arrivals were unchanged to a sample.
The production keyboard rally had distinct paddle, table and shoe
attacks at a decoded peak of 0.231. The three-angle check still
misses jumps between angles. Next sweep the full camera orbit.

## 3 · Crossings

Selecting exactly two rows moved the return by 2.98 dB between
350.75° and 351° in a sweep of independent path powers. Fade over
4 ms around the second and third path boundary and normalize the
weights. The largest modelled step in three complete 0.25° sweeps
was 0.081 dB. Phase matters in actual samples. In Chromium, the
isolated reflected waveform measured −0.424, −0.224 and −0.369 dB
right over left at 350.75°, 351° and 351.25°. The latest integrated
build passed all 58 audio checks. The same browser subtraction on
a planted pair and a single landing showed identical samples with
the paths toggled. Next include footwork in the early field.

## 4 · Shoe placement

Single supports now reflect from the estimated active foot. Paired
plants keep the direct stereo spread and send a mono sum from the
stance centre, so the image pans once. The formerly absent returns
measured −28.91 dB for the planted pair and −26.53 dB for the next
step relative to their paths-disabled renders. Peaks held at 0.0317
and 0.0580. All 58 audio tests passed including the split placement
assertion. Checking front and rear placement also exposed a level
mismatch along equal-length rays. Next isolate that gain error.

## 5 · Equal path levels

An inverse distance ratio on the fader conflicted with the direct
law, which softens attenuation to keep both players audible. Three
13 m side reflections varied by 7.27 dB across the table. Undo the
direct distance law for the early send and calibrate it at 4 m. The
first equal-level assertion still failed by 0.65 dB. One of the three
rays shared energy with an end stand in the crossover. Keep that
case bounded at 0.7 dB and separately test three 12.25 m paths
outside that taper. Those match to seven decimal places.

All 59 audio tests and the build passed. In a production tournament
quarterfinal the two decoded blade attacks measured −4.96 and
+5.03 dB right over left, followed by one scoring response. The
largest decoded peak was 0.275. This run used software graphics,
so it checks cue ordering and direction, not real-time rally tempo.
Next verify actual engine events and sample timing together.

## 6 · Integrated timing

The power sweeps could not spot a stale camera at a centred strike.
The keyboard observer now computes the shortest path separately
from each live lens and the WASM contact point. On the net exchange
all 10 contacts, five shoe sounds and one response played. The maximum
first-path error was zero to floating point precision and the maximum
pan difference was 5.56e−17. Run `node tests/audio/stream.mjs net`
after building the playable engine. The separate Chromium fixture
`node tests/audio/stands.mjs` rendered nine A/B cases at 44.1, 48
and 96 kHz. The largest onset error was 0.675 samples. The isolated
sideline returns reversed direction as expected, with balance near
−2.02 and +2.29 dB. Next address the crackle and wide stereo jumps
heard in the audience response during the quarterfinal.
