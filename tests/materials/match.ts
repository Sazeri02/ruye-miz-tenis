import { matchBall } from '../../src/app/matchBall';
import { createLoop } from '../../src/app/loop';
import { HZ, type Snapshot, type StudioContext } from '../../src/contracts';
import type { createModule } from '../../src/materials';

// Use the actual match mesh and loop. A constant, known angular velocity
// isolates surface rotation from the ball's flight in this macro view.
export function inspectMatchBall(ctx: StudioContext, library: ReturnType<typeof createModule>, spin: number) {
  const { camera } = ctx;
  camera.near = 0.01;
  camera.position.z = 0.15;
  camera.updateProjectionMatrix();
  const ball = matchBall(ctx, library);
  const snapshot = (tick: number) => ({
    tick, phase: 'rally',
    ball: { position: { x: 0, y: 0, z: 0 }, spin: { x: 0, y: spin * HZ / 12, z: 0 } },
  } as Snapshot);
  let tick = 0;
  const loop = createLoop({
    reset: () => snapshot(0),
    step: () => ({ state: snapshot(++tick), events: [] }),
  }, [library, ball], 0);
  loop.advance(0);
  loop.advance(50);
  return () => ball.dispose?.();
}
