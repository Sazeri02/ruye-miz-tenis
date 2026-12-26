# 12 · Athlete modelling

Baseline 103eb86. The game shell displays the revision and tick rate. Until it
loads departments, visit `/tests/characters/` under `npm run dev` to exercise
the same createModule and frame entry points. Drag to orbit, scroll to zoom,
set `?side=0&angle=145` for the near player, `?face&angle=45` for a close-up,
or `?match` for the two players. Automated checks use `npm test -- tests/characters`.

## Integration

The scene contains athlete-0 and athlete-1. Both start in a ready pose.
Local +Z faces the table, +Y is up, right is anatomical −X. Positions are metres.
Each frame updates the root from the snapshot without resetting animated bones.
The module exposes athletes[side].bones with hips, spine, chest, neck, head and
left/right UpperArm, LowerArm, Hand, UpperLeg, LowerLeg and Foot names in
lower camel case. Bind joint transforms are in src/characters/rig.ts.
Each player has one shared skeleton and individual skinned mesh surfaces named
skin, jersey, shorts, shoes, eyes and hair. The app owns the camera and draw loop.
The two kit designs are original. Source frame measurements are unavailable.

## Iterations

1. The seed had no player geometry. Implemented both complete rigs, skinning,
   kits and the browser fixture. Three Vitest checks and npm run build passed.
   Chromium WebGL at 500 × 700 showed 15,250 triangles and seven draws for one
   athlete including the floor. Front, side, rear three-quarter and face views
   exposed scalp intersections on both players, pointed nostrils, broad blurred
   trim, a gaping collar and featureless shoes. Next, rebuild the hairline.
