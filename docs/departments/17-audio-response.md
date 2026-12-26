# 17 · Spectator reactions

## 1 · Shared seats

The quarterfinal response sounded like a wide crackle. The two
original seeds for each channel were essentially unrelated. Between
350 and 1100 ms the left/right correlations were 0.001 and 0.015.
Send a smaller share of each block of seats to the opposite ear,
leaving the ambient bed alone. The two correlations rose to 0.455
and 0.466. The 95th percentile absolute channel difference over
10 ms windows fell from 6.28 and 6.47 dB to 5.32 and 5.84 dB.
All 60 audio checks passed. A production broadcast-view point had
one scoring response, a 0.280 maximum decoded peak through the
rally and 0.111 for the response. The onset still sounded ragged.
Next check individual clap schedules.

## 2 · Clap onset

The random source is bipolar. Sampling a delay as 110 ±310 ms put
46 of 976 generated claps before the buffer. Time the nearest hands
at 80 ±52 ms and the other sections at 240 ±180 ms after the response
cue. A trace of the same four banks showed zero negative starts in
901 claps. The onset change exposed a level imbalance. Coincident
claps caused the two sides of one bank to normalize to 0.0878 and
0.0971 RMS. Rounding the loudest peaks before the envelope restored
0.094 RMS per channel. The 60 tests passed and the broadcast-view
point had a 0.082 response peak. Next reduce the high-frequency
crackle under the palm attacks.

## 3 · Distant palm hiss

Repeated close noise bursts produced a continuous bright band.
Strengthen both stages of distance filtering in the hand bank.
Between 350 and 1100 ms, power from 5 to 11 kHz as a fraction of
the total fell from −14.54 and −13.84 dB to −19.26 and −18.43 dB.
A second-difference regression checks for excess high-frequency
power in each channel. All 61 audio tests and the build passed. The
production reaction peaked at 0.083 and kept a +2.21 dB rightward
bias in its loudest quarter second. Its background still sounded like
a stationary wash. Next model the changing vowel bands of a cheer.

## 4 · Nonverbal swell

In the main 350–1100 ms window the background had less energy in
the 360–680 Hz band than the fading crowd. Excite two broad moving
resonances with the same original noise. Across both stereo banks,
the main-window share in that band rose from 29.65 and 27.73% to
46.17 and 43.81%. It fell to 29.28 and 31.43% in the 1.30–2.05 s
window. No single FFT bin held 1% of the main-window power. The
production game scheduled one response and had no page errors.
FFmpeg reported one repeated timestamp in this MediaRecorder capture,
so use it for audition only. The 61 audio tests and build passed.
The new swell masks the last few hands. Next separate those attacks.

## 5 · Nearby hands

The last few claps blurred into the cheer. Model short finger
and palm transients 2.5–4.36 ms apart for the four foreground
spectators per side. The first attempt failed the 25 ms level
spread check at 10.66 dB. Let the extra detail emerge as the swell
subsides. The worst spread fell to 9.77 dB against the original
10 dB limit. In the 1.05–1.55 s window, the 95th percentile 5 ms
level in the 950–2400 Hz band rose above the median by 7.26 and
8.35 dB, up from 6.22 and 5.67 dB. All 61 checks and the build
passed. Production response peak 0.071. Next inspect successive
point reactions for an obvious repetition.

## 6 · Repeated scoring

The two synthesized responses alternated inside a five-step pitch
cycle. That repeated the same bank on points five and six. A Chromium
source trace found three adjacent repeats and five distinct bank/rate
pairs in 16 points. Select the bank directly from the point count.
The same trace found zero adjacent repeats and ten distinct pairs.
No additional buffers are stored. Call `responseSequence()` from
`tests/audio/browser.ts` to repeat this check.

All 11 browser fixture exports, 61 audio tests and the build passed.
The cue at the next service fell 9.43 dB with hush enabled. Live
mute was silent. A production point peaked at 0.287 through play
and 0.077 during the reaction. Next inspect startup on the next
integrated build, particularly quiet time before a healthy worker
delivers its full venue.
