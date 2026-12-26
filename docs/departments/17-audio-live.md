
# 17 · Playback verification

## 1 · Production signal

The shared browser check exercises rendering, but a disconnected audio
bus could still pass. Run `node tests/audio/live.mjs` after the release
build to monitor the actual output without a microphone, files or a second
audio path to the device. On the calibration build both channels became
audible only after activation (RMS 0.00242 and 0.00277 on the first
passing frame). Adding `--play` on the e7eff58 / 84634f1 composite
detected a Space-driven rise in peak from 0.0106 to 0.268. This first
version exits on the first loud peak. Next discriminate the hall, UI and
court so a spurious transient cannot satisfy the serve check.

## 2 · Service signal identity

A peak alone cannot distinguish a service from a loud unrelated sound.
Verify the order and scheduled lead of the two contact buffers. The
playable positive control emitted a blade at displayed tick 608 with a
34 ms lead and a board at 648 with a 7 ms lead. The output peaked at
0.272. As a negative control, the calibration release with `--play`
correctly failed on missing contacts despite a 0.017 room peak. Next
inspect the audio coverage between rendered frames under load.

## 3 · Slow frames

At 960 by 540 the fixed 8192-sample peak scan missed 7040 samples over
the keyboard run, with a longest observed gap of 10112 samples. Use the
Web Audio clock to size the peak scan up to 32768 samples and explicitly
flag unobserved samples. Keep a short RMS window. The next run encountered
the same maximum gap, missed zero samples and measured peak 0.276. Next
probe actual menu gestures and pause audio.

## 4 · Menu false positives

On the first Pause click, the UI transient triggered the early RMS check.
The reported room levels then read 0 and 0. Require at least 650 ms of
loop playback before measuring. Pause and Resume each produced exactly one
50 ms cue at the same displayed tick (232 on the composite and 236 on
calibration). Both builds measured 0.0038–0.0039 RMS per ear while
paused. The resumed composite produced two blade and two board sources
with a peak of 0.260. Next exercise blocked worker policy at the release
entry rather than only on the direct mixer.

## 5 · Policy fallback

The earlier checks could not verify the fallback through a bundled
worker URL. Add `--no-worker` to block only the venue worker and assert
one attempt. Running it with `--play` on the production composite
returned 0.00410 and 0.00377 RMS in the room, two menu clicks at displayed
tick 239 and a service peak of 0.268. The largest gap was 10496 samples,
with none missed. Next check output on the studio's latest merged game.

## 6 · Revised support guards

On the integration at 0b0176b the optional native comparison produced
three extra split-step sounds and three shuffles nine ticks late after
the new compression gate. Continue tracking grounded cadence during
preparation and reject estimated flight if successive roots accelerate
during its expected ballistic interval. Native parity returned to all
114 contacts across 9610 snapshots. A stationary cancelled split remains
ambiguous in V1. The 37 audio checks and the updated production game
(f80c6b6 with a7753ba engine and 32eb579 AI) passed. A compact keyboard
point had distinct blade, board, shoe, floor and reaction sources, no
page errors and −12.7 dBFS mono peak. The 960 by 540 trial at high load
missed the serve and the presentation meter left gaps above 80000 samples.
Next decouple monitoring from visual frame delivery.

## 7 · Continuous audio coverage

The full scene can exceed the analyser history between presentation
frames. Move test-only peak and RMS measurement to an AudioWorklet
without outputs, report any initial gap and reject gaps in continuous
venue playback. No samples are exported. The first attempt reported a
16768-sample gap. A repeat identified a gap entirely before venue
installation. At 320 by 180 with the production low tier, the final
run's 8832 uncovered samples ended at audio time 0.264 s, preceding
the room start at 1.231 s. Over the next 11.38 s there were no gaps.
Both UI cues, two blade and two board sources registered, peak 0.272.
The desktop software renderer could not reliably deliver the keyboard
gesture within its window. Next compare actual pan to camera placement.
