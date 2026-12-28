type RumbleMotor = Pick<GamepadHapticActuator, 'playEffect' | 'reset'>;
export type HapticPad = { vibrationActuator?: RumbleMotor | null };

/** A brief, mostly high-frequency tap. Amplitudes are design choices;
 * native paddle event speed (m/s) is the only input to the envelope. */
export function paddleFeedback() {
  let playing: { motor: RumbleMotor } | undefined;

  function play(device: HapticPad, speed: number) {
    if (!Number.isFinite(speed) || speed <= 0) return;
    try {
      const motor = device.vibrationActuator;
      if (!motor?.playEffect) return;
      const strength = Math.min(1, speed / 14);
      const result = motor.playEffect('dual-rumble', {
        duration: 24, startDelay: 0,
        weakMagnitude: 0.14 + 0.36 * strength,
        strongMagnitude: 0.08 * strength,
      });
      // An older preempted promise may settle after a newer effect starts.
      const effect = playing = { motor };
      const finished = () => { if (playing === effect) playing = undefined; };
      void result.then(finished, finished);
    } catch { /* Unsupported effects and unplugged motors must not interrupt play. */ }
  }

  function stop() {
    if (!playing) return;
    const { motor } = playing;
    playing = undefined;
    try { void motor.reset?.().catch(() => {}); }
    catch { /* A disconnected device may no longer accept commands. */ }
  }
  return { play, stop };
}
