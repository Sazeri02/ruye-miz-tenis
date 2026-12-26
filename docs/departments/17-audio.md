# 17 · Court audio

The V1 adapter in `src/audio/index.ts` implements `createModule(ctx)`. Install it once
under the app loop, deliver every StudioEvent, call frame and dispose on teardown.
It requires a keyboard, touch or pointer gesture to unlock browser sound. UI may call
`unlock()`, `click()` or `setVolume(channel, 0..1)` for master, court, crowd and ui.
The position model uses the last live camera lens for direction. A virtual
courtside pair follows the same azimuth at a fixed radius, falling back to
the near end until a camera frame arrives. Keep the broadcast module before
audio in frame order and call input before each physics step so the contact
model can compare consecutive velocities. Shoe steps are estimates from
player motion. Effects are synthesized locally, see assets/audio.

## Verification

Use `npm ci`, `npm test`, `npm run build`, then `npm run dev`. With the app open,
run `await (await import('/tests/audio/browser.ts')).probe(48000)` in DevTools.
The probe uses Web Audio OfflineAudioContext. Its timing excludes hardware latency.
All timings and sound parameters here refer to synthetic outputs. No match media
was available to validate against during these tests.

For a bundled game use `npm run release` and `node tests/audio/live.mjs`.
The `--compact` flag selects the low rendering tier and `--no-worker`
exercises the fallback venue. Use `--stalled-worker` instead to simulate
a worker which accepts a request but never responds. Both cases check
the initial wash and the complete room. `node tests/audio/fallback.mjs`
inspects an offline handoff with controlled delivery, including the
loop correlation and mix level. Add `--play` to the live test only with
the gameplay engine and controls present. With those modules and AI, run
`node tests/audio/stream.mjs drive` and `node tests/audio/stream.mjs block`
to compare scheduled cues against a deterministic keyboard exchange. The
additional `net`, `tape` and `skim` routes exercise three net approaches.
`AUDIO_NATIVE=1 npm test -- tests/audio` also checks native foot contacts
using a C++17 compiler and the locomotion module.

For detailed changes see the [movement](17-audio-movement.md),
[contact](17-audio-contacts.md), [venue](17-audio-arena.md),
[production](17-audio-live.md), [camera](17-audio-camera.md),
[net](17-audio-net.md), [foot support](17-audio-support.md),
[hall](17-audio-hall.md), [stands](17-audio-stands.md) and
[spectator response](17-audio-response.md) reports.

## Iterations

1. The seed had no audio. Added the event adapter, original effects bank, hall
   response and a bounded mixer. On baseline 103eb86, 11 Vitest checks and
   production build passed. Chromium opened / and a test driver loaded the module
   into the app root (the seed does not register it). A Space gesture started
   the bed, a hit and UI cue played, and double disposal released the graph.
   At 44.1/48 kHz the impact started at 7.03/7.02 ms, the right channel led by
   9.57 dB and 100 simultaneous hits stayed below 0.90 peak with 20 active voices.
   Creating the mixer took 55–68 ms. Next reduce the gesture-time CPU cost.
2. Five cold Chromium runs showed a median 82.5 ms creation cost and 79.8 ms
   to generate first applause. The live mixer now creates its direct path
   immediately, obtains the room, ambience and two stereo reactions by worker
   transfer, and cancels pending work on shutdown. Rerun medians were 1.6 ms
   and 0.3 ms, with a 25.1 ms cold outlier and 265–442 ms to load the venue
   asynchronously. The synchronous fallback is slower. The browser startup()
   fixture confirmed immediate hits and later audience output. Both sample-rate
   checks, 11 tests and build passed. The dry rally audition exposed a very
   tonal hit and noisy applause. Next improve impact texture and variation.
3. Dry soft impacts sounded pitched and had only 0.9% (blade) and 0.6%
   (board) of energy above 4 kHz for seed 3659. Added offset shell modes,
   staggered compression bursts and five independent variants per contact type.
   The same 24 kHz power-spectrum measurement reached 9.5% and 7.3%. The blade
   now has a sharper onset and the board retains a longer tail. All variants
   passed a speed/brightness check. Chromium at / passed both rates, 12 tests
   and build passed. Added rally() in the browser fixture to render the final
   mix for listening. Audience RMS in that exchange was −22.59 dBFS (2.05–2.50 s),
   louder than the hardest blade's first 50 ms at −26.35 dBFS. Next rebalance
   applause and replace its continuous hiss with more distinct clap groups.
4. The audience sounded like broadband spray. Replaced 290 uniformly
   scattered bursts with 17 staggered spectator patterns per channel, shaped
   the wash and rolled off the distant palm transients. Seed 3659 energy above
   4 kHz fell from 38.0% to 4.0%. The Chromium rally measured −29.51 dBFS for
   the same applause window, 3.16 dB below the blade. Audition confirmed a
   softer swell and individually audible claps. Build, 13 tests, worker and
   44.1/48 kHz browser probes passed. Next verify pre-unlock mute behavior.
5. A pre-activation zero still leaked peaks of 0.3605 master/court, 0.3681
   UI and 0.000119 crowd. Gains now initialize before playback, follow a
   finite 5 ms live ramp, and affect the room return with the direct signal.
   Chromium silence() rendered exact zeros on both channels for each saved
   mute and after a mid-impact court mute. Worker startup, gesture teardown,
   both sample rates, audition, 13 tests and build passed on V1. Next test the
   production worker bundle and the integrated game loop as it becomes available.

The browser fixture also exports startup(), silence() and rally(). To listen in
a user-activated browser, play the AudioBuffer returned by rally() through a
BufferSource connected to a running AudioContext.

6. The integrated V1 engine emits serve on hand release, then paddle on
   collision. A seed-0, 0.5-power WASM trace had these at ticks 1 and 96.
   Previously a Chromium Space serve triggered two blade sounds roughly
   0.4 seconds apart. Reset the rally counter on silent release, play only
   the paddle and read audio time after any cold synthesis. Rerun produced
   one racket, two table contacts, one floor and one reaction, with the
   first blade scheduled 7 ms ahead instead of 2 ms late. Verified 14
   standalone and 19 combined Vitest cases, build and Chromium audio
   probes. The temporary composite used architecture f2385f6, engine
   7359e64, ball c132d71, paddle e0a4351, biomechanics b5911dd, controls
   9ca3274, AI 4252015 and match c0eea4b. Native and Emscripten 4.0.10 built,
   the site loaded the module automatically, and no browser errors occurred.
   The aggregate bundle produced a Vite chunk-size warning. Next evaluate
   microphone balance on floor rebounds and rapid rally transitions.
7. Reusing a slowed board for floor impacts retained 9.67% of energy
   after 20 ms on seed 3659. A dedicated short mat compression with shell
   resonance retains 0.42%, vs 3.25% for a normal board. Verified 16
   standalone and 21 composite tests and both builds. One simultaneous
   load test recorded only the bed, with no decoded serve verified in
   that run. Isolated keyboard rerun showed 110 ms blade, two 160 ms
   board sources, 90 ms floor and reaction at the same simulation tick,
   with no browser errors. The audition fixture now groups same-time events
   under one offline suspension and checks the crowd is audible. Next
   separate direct and reflected level falloff across the table.
8. Equal-speed strikes at z = ±1.70 m had the same reflected-to-direct
   balance (−25.72 dB) despite a 2.54 dB direct level difference. A separate
   per-voice room send before the pan now lets both channels receive the
   room and changes that balance with depth. The Chromium depth() fixture
   measured −28.28 dB near and −24.50 dB far, preserving direct levels and
   the 9.57 dB lateral test. The synthetic exchange, saved and live mutes,
   standalone 16 and composite 21 tests, builds and keyboard serve passed.
   Next stress tick timing at 25 fps and under uneven render pacing.
9. Both tournament references were independently reported at 25 fps.
   Used that rate as a timing stress case only, without assigning recorded
   hits to specific frames. After four seconds at 25 fps the synthetic
   31-tick sequence retained up to 42.83 ms lookahead at 120 fps. Track
   recent frame intervals and trim excess lead at a bounded rate. One
   second after switching, maximum lead is now 15.33 ms (23.67 ms at
   60 fps), worst spacing change during acceleration 5.33 ms. Steady
   25 fps timing error stayed below 1 µs. Sudden slowdown to 25 fps can
   still deliver a late batch. The build, 17 standalone and 22 composite
   tests, rendered exchange and production keyboard serve passed. Next
   examine whether suspended audio resumes stale reactions.
10. A simulated document visibility change left a 2.35 s reaction queued
    across suspension. Stop transients, remove pending crowd work and reset
    the room history and clock on hide or tick rewind. Keep the audience bed
    and volumes. Visibility rerun suspended and resumed with no old voices.
    The rewind() fixture measured 0.424 peak before reset, 0.0093 ambience
    in the gap and 0.379 after a new strike. The 17 standalone and 22
    composite tests, builds, Chromium probes, audition and Space serve passed.
    Next compare shoe cadence to native weight transfer on short changes
    of direction.
