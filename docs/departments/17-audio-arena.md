
# 17 · Venue response

Listening and keyboard tests use the same local Chromium composite as
the contact work. All measurements are from our original generated sounds.
The earlier byte comparison for the venue used 48 kHz, corrected in the
contact notes. The separate fallback equality test runs at 44.1 kHz.

## 1 · Repeated noise

A sustained 18 s bed at 44.1 and 48 kHz rendered identical waveforms at
all four multiples of 3.83 s (correlation 1.00). Modulate only the bed
playback rate by up to 1.4% using a slow control signal. The maximum
absolute correlation fell below 0.026 at both rates. RMS changed by less
than 0.15 dB. The integrated build and 31 tests passed and the keyboard
point peaked at −12.7 dBFS in a mono audition. The wash still sounds
bright. Next measure its high-band content and address spectator distance.

## 2 · Spectator distance

Listening revealed a constant bright wash behind the contacts. FFT of
each 24 kHz bed channel put 24.9–25.0% of energy above 3.5 kHz. Blend a
small direct component with two progressively darker rows. This brought
the share down to 1.52–1.53%, with an energy centroid near 703 Hz. The
loop seam is within 0.51 first-difference standard deviations. Mixed RMS
is 0.00452 and absolute periodic correlation below 0.051 at both output
rates. Integrated build, 32 tests and the keyboard exchange passed with a
mono peak of −13.5 dBFS. Next connect the room level to live rally progress.

## 3 · Audience follows the exchange

A comparison against an idle room measured 0 dB change through the whole
point. The V1 frame now passes the current phase and stroke count into a
smoothed bed gain. At 48 kHz the same paired 5 s renders gave −5.35 dB
after the initial hush, +2.55 dB at the end of a sustained rally and
within 0.001 dB of the idle level after settling. The 33 tests include
let, long-rally and ready levels. Listening to the keyboard point gave
clear contact transients and a mono peak of −13.2 dBFS, without page
errors. Next check reaction overlap when a new serve starts after 1 s.

## 4 · Fast restarts

Applause ran through a second serve with 0 dB change. At a toss, dismiss
queued applause and ease existing reaction gains toward zero with a 115 ms
time constant. A paired Chromium nextServe() render reduced total crowd
energy by 11.14 dB around the next strike. The initial response and a
subsequent reaction were unchanged. The first device test pressed Space
before input was re-enabled and did not serve. Repeating after ready
triggered the fade at displayed tick 1232 and a blade source at 1324.
Both exchanges were audible. The 33 tests and build passed with no browser
errors. Next evaluate score pressure and match versus game reactions.

## 5 · Score pressure

Equal-length points at 1–0 and 10–10 both rendered −35.72 dBFS over
0.5–1.0 s. Game and match wins were also identical at −26.63. Use the
published final phase to resolve compound events once and taper the
pressure contribution by score margin. Under the same single-hit inputs
the four windows were −35.72, −31.56, −27.81 and −25.08 dBFS. The
strongest peak was 0.336. All 34 tests, production build and a keyboard
point passed. A separate audition of three reactions exposed clumps of
claps, particularly on the final point. Next measure palm density.

## 6 · Clap density

At 24 kHz, measure the 95th–5th percentile spread of 25 ms RMS windows
over 0.35–1.10 s. The four synthesized channels spanned 10.10–11.12 dB
with audible clumps. Vary 39 spectators per side in start, inter-clap
interval, resonant pitch, distance and stopping time. Spread fell to
7.94–9.28 dB, and the fast-serve probe retained 13.20 dB separation.
The integrated build, 35 tests, keyboard exchange (mono peak −13.0 dBFS)
and three-reaction audition passed. The first pair now leans left by
2.38 dB in RMS. Next balance reaction channels across seeds.

## 7 · Stereo centre

Peak-only normalization created a 2.75 dB RMS range across four seeds.
Normalize the longer reactions by sustained energy while retaining the
unit peak bound. All four are now −20.54 dBFS RMS, with peak below
0.979 and absolute interchannel correlations below 0.026. The repeated
serve probe retained 10.50 dB separation and the integrated 36 tests
and keyboard point passed. Audition peak −13.3 dBFS after mono Opus
conversion. Next bring repeatable live output checks into the checkout.
