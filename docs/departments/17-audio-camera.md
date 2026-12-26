
# 17 · Camera, court and spectators

Numerical camera sweeps use the real WASM stream, engine a7753ba, AI
32eb579 and studio broadcast rig. For entry auditions the same branches
were added locally to f80c6b6 and the audio changes. The browser captures
only the game's own output. Wall times on the software renderer do not
represent match intervals. No recordings are distributed.

## 1 · Sideline orientation

The previous near-end stereo pair put 8 of 24 broadside and 4 of 20
wide off-centre contacts in the wrong ear across four service powers.
Copy the live camera transform and lens at each frame, project the
contact centre into a bounded pan and hold the last live framing through
point edits. All 60 contacts with projected |x| above 0.05 across three
cameras now have matching signs. A keyboard audition showed right/left
energy of −4.73 dB on the near service and +4.47 dB on the return, compared
with −1.90 and −0.77 dB in the prior run. All 39 audio tests and build
passed. One floor start was logged 2 ms late across a clock update. Next
check shoe placement against the actual root positions.

## 2 · Shoe position

The same sideline sweep found eight opposite and four centred shoe
events out of twelve. Map the estimated support point at floor height
through the copied lens. The browser game now placed the three shoe
sources at +0.419, −0.430 and −0.419. All twelve sideline signs matched
the projected foot. The 40 checks and production build passed. The
audition showed distinct blade peaks with right/left differences of
−4.98 and +4.59 dB. From this trial on the composite uses 0b0176b as
the updated studio base. Next correct the fixed near-end attenuation
that still favours one player in broadside shots.

## 3 · Broadcast depth

A 12 m/s stroke at z = ±1.8 m had a fixed 2.69 dB direct and 4.00 dB
relative room imbalance in every view. Rotate the four-metre microphone
radius to match the camera's horizontal axis. The sideline difference
fell to 0.093 dB direct and 0.134 dB relative room, while the player's
view retained 2.68 dB direct depth. Changing zoom alone leaves the level
unchanged. Build and 41 checks passed. Both strikes and three shoe
sources were present in a keyboard point with no page errors. The crowd
currently has no directional response to a winner. Next stage the first
nearby claps while retaining a diffuse tail.

## 4 · Audience direction

With matched seeds, a 10–10 response had the same early and late balance
regardless of which end scored. Give the initial claps a bounded cue
towards the projected scoring player and ease the stereo panner back to
centre after 350 ms. The Chromium left and right winner cases gave −0.876
and +0.845 dB right/left energy at 0.29–0.65 s. Their 1.75–2.12 s balances
differed by under 0.001 dB. The release exchange triggered one reaction
at pan +0.24 with no page errors. All 42 tests passed. Next use actual
changes in normal velocity to distinguish glance from reversal.

## 5 · Return timbre

The native blade event reports exit speed. In 24 WASM serves and 24
returns the magnitude of the change along local blade Z averaged 0.922
and 1.317 times exit speed respectively. Derive a response from that
component with some excitation from exit speed. Fall back to exit speed
when snapshots disagree or a prior velocity is missing. At fixed 10 m/s
output a five-level glance-to-reversal sweep moved the energy centroid
from 1648 to 2308 Hz, increasing RMS by 4.52 dB. The 43 audio checks
and browser point passed. The first seven recorded seconds contained only
room sound on this slow run. Listening used the full recording starting
at the first transient. Next compare the spectral balance at opposite
microphone distances and retain a repeatable browser test.

## 6 · Distance colour

Near and far direct attacks gave identical first-difference brightness
before the 12 ms wall arrival. Add a mild 2.6 kHz high shelf on the
direct court path with up to 4.08 dB of cut. The distanceColour() probe
measured 1.329 and 1.338 dB relative brightness differences at 44.1 and
48 kHz. The 48 kHz probe retained 7.02 ms onset and a 0.8985 stress
peak. All mute channels returned zero. Build, 44 checks and a player-view
audition passed with no browser errors. The two blade pans were −0.021
and −0.057 in this view. Next verify full event coverage and camera
agreement through a scripted multi-return keyboard rally.

## 7 · Multi-return entry coverage

A successful service check can miss errors after the first bounce. The
new optional stream.mjs fixture compares actual source starts and pans
against an independent event observer on the Vite entry. The drive and
block routes each registered all seven physical events at the correct
ticks, three shoes and one reaction. Maximum pan error was below 3e−17
in both runs. Chromium uses a controlled presentation clock here, with
the real device clock continuing independently. The shared keyboard
routes now both end at tick 505 on this engine. Next probe a different
return timing that reaches a net contact.
