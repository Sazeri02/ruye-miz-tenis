# Skeletal animation

Call `createModule(ctx)` once before the character module. Forward `input`, `event`, `frame` and `dispose` through the architecture loop. The scene contains two groups named `studio.animation.0` and `studio.animation.1`. Their 17 named bones are also accessible through `module.rigs[side].skeleton`. Attach visuals in bone-local coordinates with limb segments pointing down Y. The rig owns transforms and the character module owns meshes. Near faces −Z and far faces +Z. Root is the feet midpoint in court space. The right hand targets paddle-local (0, −0.13, 0) metres. Read `gripError` in metres for unreachable targets. A presentation pose never changes the paddle or adjudicates a hit.

For a known future impact call `module.cue(side, stroke, impactTick, nowTick)`. Without a cue, near input and either player's serve or paddle events drive action changes. `motion.stage` gives the current phase. Timing values are original design choices pending verified frame measurements. No media is needed to run the module.

## Verification log

1. The architecture seed supplied no articulated motion. Added skeletons, six timed torso/weight-transfer profiles, gaze and two-link arm and leg IK. `npm run build` and `npm test` passed on baseline 103eb86 with 9 cases. Six 481-tick sweeps kept segment-length and stationary ankle-height errors below 1 µm. In Chromium the app root showed the architecture seed. At `/tests/animation/pose.html` the separate Three.js diagnostic mannequin showed bent knees and weight transfer in front, side and rear views at forehand ticks 215, 240 and 268. Fixed paddle test displayed 0.0 mm grip residual. The unconnected neck and shoulder gaps belong to this diagnostic geometry. Next test moving targets and reach limits.
