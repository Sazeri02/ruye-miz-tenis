# 17 · Court surrounds and footwork

This work uses original generated effects. The [reference ledger](../reference/observations.json)
brackets visible strokes, and the [keyboard study](../reference/exchange.md)
describes reproducible inputs. Neither provides calibrated acoustics. The
synthesis parameters and listening judgements below are design choices.
The engine supplies event ticks. Foot support remains an estimate from
the published root positions.

## Listening checks

Run `AUDIO_NATIVE=1 npm test -- tests/audio` and `node tests/audio/venue.mjs`
after installing the README prerequisites. The latter renders the real
Web Audio graph in Chromium at 44.1 and 48 kHz. It subtracts a matched
dry pass, isolating the room before comparing opposite positions. It
also checks mono playback, mute and reset with delayed sound in flight.

After `npm run release`, run `node tests/audio/live.mjs --compact --play`
and `node tests/audio/stream.mjs drive`. To hear a harder change of
direction, serve with Space, press D during the first flight, then
reverse with A. A controlled run used Space at 120 ms, D from 580 to
1240 ms and A from 1240 to 1920 ms. It produced seven estimated shoe
contacts including four fully loaded steps. Machine speed affects live
presentation. These readings do not measure audio hardware latency.

## Observations against 8f98c20

1. A repeated loaded step had a bright whistle. Subtract each of the five
   shuffles from its matching loaded sole. The slip's first-difference
   energy divided by signal energy was 0.497–0.589. Overlapping tread
   contacts, short changes in traction and band-limited rubbing brought
   it to 0.166–0.232. The first 15 ms now match across each pair.
2. The original hall returned the same stereo field for either end of a
   broadside exchange. The first reflections now follow two virtual
   surrounds. Their effective separation interpolates between the modeled
   8.4 m width and 15.4 m length. Only the extra path length contributes
   delay, assuming 343 m/s and a range of 11–48 ms. At 48 kHz the
   right-to-left level in the isolated 28–35 ms return changed from
   −0.47 dB for both strikes to −9.03 and +9.91 dB.
3. The first pass changed balance with the device rate because the tail
   consumed a different number of random values. Separate the sparse
   arrival seed and build the diffuse field over 12 ms. The broadside
   44.1 kHz readings were −8.90 and +10.03 dB. Across the two rates and
   both camera positions the first 50 ms of the room lost at most 2.38 dB
   in mono. The direct transient began at 7.01–7.02 ms.
4. The audience wash had almost independent left and right channels.
   Overlapping groups share a quiet low band. The full bed's channel
   correlation rose from 0.004 to 0.157, while first differences measured
   0.023. A constant-power splice reduced the short startup loop's first
   125 ms deficit from 1.58–1.61 dB to 0.13–0.26 dB.
5. Staggering the claps initially left a single crowded peak controlling
   one channel's level. A soft peak response and shorter palm transients
   restored the four channels to 0.094 RMS. Front and back rows start at
   different times. The 95th–5th percentile spread of 25 ms levels during
   0.35–1.10 s stayed between 6.98 and 9.03 dB.
