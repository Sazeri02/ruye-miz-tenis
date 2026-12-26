# 17 · Hall response and startup

## 1 · Frequency-dependent decay

On top of 11e5795, compare the same four generated cues (blade, board,
return, shoe) in the Chromium Web Audio graph without crowd. At 48 kHz
the ratio of 3–8 kHz to 300–1500 Hz actually rose from −9.85 dB at
80–132 ms to −9.08 dB at 250–470 ms. Decay the high component of the
diffuse field faster. The ratio fell from −11.24 to −15.42 dB, and
all five rates from 24 to 96 kHz now gave at least 4 dB of darkening.
This is a design target for the synthetic hall. All 53 audio checks,
build and a production court-camera audition passed. The first hit
peaked at 0.253. On the original release in a separate blocked-worker
run under software rendering load, the room bed started 50.70 audio
seconds after unlock. Next make the venue audible promptly even if
the browser cannot run the synthesis worker.

## 2 · Blocked worker

A short stereo wash on the audience bus now covers fallback generation.
Use 8 kHz filtered noise and overlap the loop seam. The same entry with
a denied worker started its loop after 41 ms and a follow-up after 20 ms.
The build and 54 audio tests passed. The production worklet still reported
a startup gap of 25216 samples, then 11520 on a diagnostic run. A separate
controlled 24 kHz browser render with installation held to 1.25 s showed
a 50 ms RMS minimum of −55.07 dBFS between roughly −48 dBFS beds.
Next fix the dip, then investigate the early meter discontinuity.

## 3 · Handoff

Crossfade the two independent beds over 320 ms, starting from the
current gain if the fallback finishes early. Added a repeatable delayed
delivery browser test in `tests/audio/fallback.mjs`. At 24 kHz the
lowest handoff window rose to −47.98 dBFS against a prior −47.92 dBFS.
The same audition preserved both ends of the transition. Build and 54
tests passed. Live measurement still failed. Instrumentation showed
a quantum labelled frame 3584 (81 ms) before meter attachment at
392 ms, then frame 17408 at 395 ms. Next isolate pre-attachment
timestamps and keep testing for gaps after observation starts.

## 4 · Meter attachment

Record the creation frame in processorOptions and separately count
quanta labelled before this frame. Retain gap detection from the first
observable block. The blocked-worker entry now requires both the prompt
temporary bed and confirmed output after handoff. The initial bed
started at 20.3 ms. With one pre-attachment block, coverage began at
223 ms, within 3 ms of attachment. No gaps followed through 4832
quanta and both UI checks passed. Complete handoff still took 13.14 s
on that software-rendering run. Next shorten full room preparation.

## 5 · Delayed preparation

During scripted 120 ms delays between browser messages the median
number of fallback callbacks was 116 across three trials. Keep 3 ms
targets for responsive delivery and allow up to 9 ms after a long wait.
The same exercise used a median of 49 callbacks. Targets are cooperative,
not hard runtime ceilings. A separate production run delivered the full
room at 11.32 s, with no gaps across 4128 observed quanta. Wall times
depend on load. Build, 54 audio checks and delayed handoff passed.
Next address the cost of the generated palm and court modes.

## 6 · Mode cost

Profiling one warm browser reaction spent 73.7 of 90.8 ms on individual
palm loops. Seed a damped sinusoid with two samples and advance it by
recurrence instead of calling sine on every sample. Across 61 cached
layers and four reactions only five samples differed and the largest
absolute difference was 5.69e−14. In three warm alternating-order runs
the four-reaction median fell from 395.9 to 305.8 ms. The cold run
regressed from 689.6 to 731.8 ms and short-bank timing was inconsistent.
The release audition retained blade peaks of 0.243 and 0.276, four shoes
and one reaction. Build, 54 checks and delayed delivery passed. Next
recover if a worker accepts the request but never answers.

## 7 · Missing response

A browser fixture that accepted messages but sent no reply left the
venue silent after five seconds. Add a two-second timeout, cancel it on
completion or disposal, and detach callbacks before termination. A clock
trial now terminated both the abandoned and disposed worker. The real
`--compact --stalled-worker` route started the wash at 2.16 s and the
full venue at 14.94 s with no gaps in measured playback. All 54 checks,
build and the delayed transition test passed. An earlier point can still
lose its reaction. A 550 ms score followed by 2.5 s installation stayed
at −48.19 dBFS with zero active voices. Next protect such scores.

## 8 · Early score

The 450 ms pending queue could silently discard a point, even after
the temporary audience was audible. Generate a compact stereo response
when no cached reaction exists. The delayed 550 ms score now scheduled
one voice, with −35.97 dBFS during reaction and −47.39 dBFS later. No
duplicate followed installation. A production point with both response
and fallback delivery held scheduled one 1052 ms reaction with a 152 ms
lead. All 55 checks and build passed. Median first response generation
on five fresh pages was 30.9 ms. Next reduce work on the scoring frame.

## 9 · Compact reaction cost

Reverse a private copy of the playing low band for the compact
reaction. Limit each pressure burst to 136 samples and taper the ends.
Across five fresh pages the median first-reaction cost fell from 30.9
to 15.9 ms, with a worst revised run of 30.7 ms. The 56 checks cover
both fallback channels, all four seeds and unchanged playing samples.
The controlled reaction measured −35.67 dBFS. The release point
scheduled one reaction after the floor at a 152 ms lead. An isolated
provisional wash had 0.981 repeated-waveform correlation at 1.052 s.
Next break up the exposed loop during longer waits.

## 10 · Repeated ambience

During extended startup the short audience loop repeated exactly.
Connect its playback rate to the existing low-frequency control and
release the link on handoff. The browser test now holds delivery until
2.5 s. Correlation at the loop period fell from 0.981 to 0.014.
Handoff minimum was −48.21 dBFS after a mean of −47.82 dBFS.
Build and 56 checks passed. On the production worker-denied route the
wash started after 20 ms and the complete venue after 6.74 s. There
were no gaps in 2464 observed blocks. Next make the early point and
restart behaviour repeatable in the browser fixture.

## 11 · Repeatable point coverage

The earlier point and restart checks required manual instrumentation.
Extend the delayed delivery test to count source starts and compare mix
levels before and after a reset. The point measured −35.57 dBFS versus
−48.21 dBFS after reset. Both scheduled one source and the subsequent
level matched the room-only output at −47.74 dBFS. A separate normal
production service test reported a one-quantum gap of 128 samples at
8.205 s after startup. Next add diagnostics for missing input blocks
and timestamp regressions, keeping the strict gap check.

## 12 · Clock diagnostics

Count empty inputs and backward timestamps and include these in the
continuous room check. Export the full diagnostic object on failure.
A diagnostic rerun had 8.88 s of room coverage without a gap. The
stricter production service run measured 0.280 peak, one pre-attachment
block, 4672 observed blocks, zero empty inputs, zero rewinds and zero
missed samples through 12.33 s of room playback. The isolated gap in
cycle 11 could not be reproduced. These measurements do not establish
hardware output latency or prove glitch-free operation under all loads.
Next verify this revision on the latest integrated game and measure
how early reflections respond to the angle of the camera.
