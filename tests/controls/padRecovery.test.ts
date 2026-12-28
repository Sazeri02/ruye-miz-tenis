import { expect, it } from 'vitest';
import { controlOptions, gamepadReader, PlayerInput, shapeStick } from '../../src/controls';

function device(index = 0) {
  return {
    id: 'standard pad', index, connected: true, mapping: 'standard' as const, timestamp: 0,
    axes: [0, 0, 0, 0],
    buttons: Array.from({ length: 16 }, () => ({ value: 0, pressed: false, touched: false })),
  };
}

it.each([0, 2])('claims a spare controller by radius at every heading on stick %i', axis => {
  for (let n = 0; n < 32; ++n) {
    const a = n * Math.PI / 16;
    const p = new PlayerInput();
    const pad = gamepadReader(p);
    const pads = [device(0), device(1)];
    pad.poll(pads, 0);
    for (const r of [0.34, 0.36]) {
      pads[1].axes[axis] = r * Math.cos(a);
      pads[1].axes[axis + 1] = r * Math.sin(a);
      pad.poll(pads, r * 100);
      const { move, aim } = p.sample(40);
      const strength = axis ? Math.max(Math.abs(aim.x), Math.abs(aim.y)) / .88 : Math.hypot(move.x, move.y);
      expect(strength).toBeCloseTo(r < .35 ? 0 : shapeStick(r, 0).x, 10);
    }
  }
});

it('uses separate radial dead zones on the gamepad without changing touch or the outer rim', () => {
  const p = new PlayerInput({ padMoveDeadZone: .25, padAimDeadZone: .08 });
  const pad = gamepadReader(p);
  const d = device();
  d.axes = [.15, -.2, .1, 0];
  pad.poll([d], 1);
  expect(p.sample(1).move).toEqual({ x: 0, y: 0 });
  expect(p.sample(1).aim.x).toBeCloseTo(.88 * ((.1 - .08) / .92) ** 1.35, 10);
  d.axes = [.6, -.8, .8, .8];
  pad.poll([d], 2);
  expect(p.sample(2)).toMatchObject({ move: { x: .6, y: .8 }, aim: { x: .88, y: -.88 } });
  pad.cancel();
  p.analog('touch', { x: .2, y: 0 }, { x: .1, y: 0 });
  expect(p.sample(3)).toMatchObject({ move: shapeStick(.2, 0), aim: { x: 0, y: 0 } });
});

it('uses per-stick thresholds for resume and respects disabled, swapped and inverted axes', () => {
  const p = new PlayerInput({ padMoveDeadZone: .3, padAimDeadZone: .05 });
  const pad = gamepadReader(p, undefined, undefined, { move: [2, -1], aim: [1, 0], invertAimY: true });
  const d = device();
  d.axes = [.08, 0, .2, 1];
  pad.poll([d], 1, true);
  d.axes = [1, 0, 1, 1];
  pad.poll([d], 2);
  expect(p.sample(2)).toMatchObject({ move: { x: 1, y: 0 }, aim: { x: 0, y: 0 } });
  d.axes[0] = .05;
  pad.poll([d], 3);
  d.axes[0] = 1;
  pad.poll([d], 4);
  expect(p.sample(4).aim.y).toBe(.88);
});

it('accepts bounded dead-zone links, keeps host tuning and ignores malformed values', () => {
  const options = controlOptions('?padMoveDeadZone=.24&padAimDeadZone=.1&padTriggerDeadZone=0&controlMode=tap',
    { tuning: { padAimDeadZone: .12, serveBufferMs: 400 } });
  expect(new PlayerInput(options.tuning).tuning).toMatchObject({
    padMoveDeadZone: .24, padAimDeadZone: .12, triggerDeadZone: 0, trigger: 'press', serveBufferMs: 400,
  });
  for (const bad of ['', ' ', 'NaN', 'Infinity', '0x0', '-.1', '.61']) {
    const link = `?padMoveDeadZone=${bad}&padAimDeadZone=${bad}&padTriggerDeadZone=${bad}`;
    expect(new PlayerInput(controlOptions(link, { tuning: { deadZone: .2 } }).tuning).tuning)
      .toMatchObject({ padMoveDeadZone: .2, padAimDeadZone: .2, triggerDeadZone: .05 });
  }
});

it.each(['button', 'stick', 'trigger'])('requires a real release before another pad can claim by %s', kind => {
  const p = new PlayerInput({ trigger: 'press' });
  const pad = gamepadReader(p);
  const spare = device(1);
  const pads = [device(), spare];
  function read(value: number, time: number) {
    if (kind === 'stick') spare.axes[0] = value;
    else spare.buttons[kind === 'button' ? 5 : 7].value = value;
    pad.poll(pads, time);
    return p.sample(time);
  }
  const middle = kind === 'button' ? .45 : .34;
  read(.8, 1);
  read(middle, 2);
  expect(read(.8, 3)).toMatchObject({ strike: null, move: { x: 0 }, trim: 0 });
  read(0, 4);
  const next = read(.8, 5);
  if (kind === 'stick') expect(next.move.x).toBeGreaterThan(0);
  if (kind === 'trigger') expect(next.trim).toBeGreaterThan(0);
  if (kind === 'button') expect(next.strike?.shot).toBe('serve');
});

it('does not steal the controller or issue a stroke from non-finite sensor values', () => {
  const p = new PlayerInput({ trigger: 'press' });
  const pad = gamepadReader(p);
  const spare = device(1);
  const pads = [device(), spare];
  pad.poll(pads, 1);
  spare.axes = [Infinity, .2, NaN, .2];
  spare.buttons[7].value = Infinity;
  spare.buttons[5].value = Infinity;
  pad.poll(pads, 2);
  expect(p.sample(2)).toMatchObject({ move: { y: 0 }, aim: { y: 0 }, trim: 0, strike: null });
  pads[0].buttons[6].value = .525;
  pads[0].buttons[7].value = Infinity;
  pad.poll(pads, 3);
  expect(p.sample(3).trim).toBeCloseTo(-.5);
});

it.each(['unplug', 'missing', 'replacement', 'unavailable', 'resume'])(
  'isolates held controls after %s, preserving other inputs and fresh gestures', mode => {
    const p = new PlayerInput();
    const pad = gamepadReader(p);
    const d = device();
    pad.poll([d], 1);
    d.buttons[5].pressed = true;
    pad.poll([d], 2);
    expect(p.sample(2).preparing).toBe('serve');
    p.button('keyboard', 'W', 'forward', true, 3);
    if (mode === 'unplug') pad.disconnect(0);
    if (mode === 'missing') pad.poll([null], 3);
    if (mode === 'replacement') d.id = 'replacement';
    if (mode === 'unavailable') pad.cancel();
    d.axes = [1, 0, 0, 0];
    d.buttons[6].value = 1;
    d.buttons[12].pressed = true;
    pad.poll([d], 4, mode === 'resume');
    expect(p.sample(4)).toMatchObject({
      move: { x: 0, y: 1 }, aim: { x: 0, y: 0 }, trim: 0, preparing: null, strike: null,
    });
    p.button('keyboard', 'W', 'forward', false, 5);
    d.axes[2] = 1;
    d.buttons[7].value = 1;
    pad.poll([d], 6);
    expect(p.sample(6)).toMatchObject({ move: { x: 0 }, aim: { x: .88, y: 0 }, trim: 1 });
    pad.poll([device()], 7);
    expect(p.sample(7).strike).toBeNull();
    const fresh = device();
    fresh.axes[0] = -1;
    fresh.buttons[5].pressed = true;
    pad.poll([fresh], 8);
    expect(p.sample(8)).toMatchObject({ move: { x: -1 }, preparing: 'serve' });
    pad.poll([device()], 9);
    expect(p.sample(9).strike?.shot).toBe('serve');
  });

it.each([true, false])('keeps a fresh spare press across loss of the owner (event %s)', event => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  const owner = device();
  const spare = device(1);
  pad.poll([owner, spare], 10);
  owner.buttons[0].pressed = true;
  pad.poll([owner, spare], 20);
  if (event) pad.disconnect(0);
  spare.buttons[5].pressed = true;
  pad.poll([null, spare], 30);
  expect(p.sample(30)).toMatchObject({ preparing: 'serve', strike: null });
  pad.poll([null, device(1)], 50);
  expect(p.sample(50).strike?.shot).toBe('serve');
});

it('never treats a held spare as a fresh edge when the owner disappears', () => {
  const p = new PlayerInput({ trigger: 'press' });
  const pad = gamepadReader(p);
  const spare = device(1);
  spare.axes[0] = 1;
  spare.buttons[5].pressed = true;
  pad.poll([device(), spare], 1);
  pad.poll([null, spare], 2);
  expect(p.sample(2)).toMatchObject({ strike: null, move: { x: 0 } });
  pad.poll([null, device(1)], 3);
  pad.poll([null, spare], 4);
  expect(p.sample(4).strike?.shot).toBe('serve');
});

it.each(['idle', 'unplugged', 'missing'])('uses the last poll when the %s owner yields to a stale clock', mode => {
  const p = new PlayerInput({ trigger: 'press' });
  const pad = gamepadReader(p);
  const spare = device(1);
  spare.timestamp = 5;
  pad.poll([device(), spare], 200);
  if (mode === 'unplugged') pad.disconnect(0);
  spare.buttons[0].pressed = true;
  pad.poll([mode === 'idle' ? device() : null, spare], 220);
  expect(p.sample(222).strike).toMatchObject({ shot: 'drive', time: 220 });
  expect(p.timing()).toMatchObject({ dispatchMs: 0, pollMs: 2, outcome: 'delivered' });
});

it.each([0, 1_700_000_000_000.25])('preserves hardware charge, expiry and timing on clock origin %d', origin => {
  const p = new PlayerInput();
  const clock = { timeOrigin: 1_700_000_000_000.25, now: () => 400 };
  const pad = gamepadReader(p, undefined, undefined, {}, clock);
  const d = device();
  function read(down: boolean, at: number, received: number) {
    d.timestamp = origin + at;
    d.buttons[0].pressed = down;
    pad.poll([d], received);
    return p.sample(received);
  }
  read(false, 1, 2);
  read(true, 10, 20);
  expect(read(false, 190, 240).strike?.power).toBeCloseTo(.64);
  expect(p.timing()).toMatchObject({ dispatchMs: 50, pollMs: 0 });
  read(true, 245, 250);
  expect(read(false, 260, 336).strike).toBeNull();
  expect(p.timing()).toMatchObject({ dispatchMs: 76, outcome: 'expired' });
});

it('does not consume a live button edge when polling time regresses or is malformed', () => {
  for (const invalid of [NaN, Infinity, 40]) {
    const p = new PlayerInput({ trigger: 'press' });
    const pad = gamepadReader(p);
    const d = device();
    pad.poll([d], 50);
    d.buttons[5].pressed = true;
    pad.poll([d], invalid);
    expect(p.sample(50).strike).toBeNull();
    pad.poll([d], 60);
    expect(p.sample(60).strike).toMatchObject({ shot: 'serve', time: 60 });
  }
});

it('pulses once per armed contact, only on the owning pad, and retires outstanding effects', async () => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  const pulses: GamepadEffectParameters[] = [];
  let resets = 0;
  let finish!: (result: GamepadHapticsResult) => void;
  const motor: Pick<GamepadHapticActuator, 'playEffect' | 'reset'> = {
    playEffect(type, params) {
      expect(type).toBe('dual-rumble');
      pulses.push(params!);
      return new Promise(resolve => { finish = resolve; });
    },
    async reset() { resets++; return 'complete'; },
  };
  const d = { ...device(1), vibrationActuator: motor };
  pad.poll([device(), d], 1);
  d.buttons[5].pressed = true;
  pad.poll([device(), d], 2);
  pad.contact(5);
  expect(pulses).toHaveLength(0);
  pad.armFeedback(true);
  pad.contact(5);
  pad.contact(10);
  expect(pulses).toHaveLength(1);
  expect(pulses[0].duration).toBeLessThan(50);
  const first = finish;
  pad.armFeedback(true);
  pad.contact(1000);
  expect(pulses[1].weakMagnitude).toBeGreaterThan(pulses[0].weakMagnitude!);
  expect(pulses[1].weakMagnitude).toBeLessThanOrEqual(1);
  first('preempted');
  await Promise.resolve();
  pad.armFeedback(true);
  pad.disconnect(0);
  expect(resets).toBe(0);
  pad.disconnect(1);
  expect(resets).toBe(1);
  pad.poll([d], 3);
  pad.contact(10);
  pad.armFeedback(true);
  pad.armFeedback(false);
  pad.contact(10);
  expect(pulses).toHaveLength(2);
  finish('complete');
});

it('isolates missing, blocked and failing motors from gameplay', async () => {
  const p = new PlayerInput({ trigger: 'press' });
  const pad = gamepadReader(p);
  const blocked = () => { throw new Error('unavailable'); };
  const rejected = async () => { throw new Error('rejected'); };
  for (const playEffect of [undefined, blocked, rejected]) {
    const d = { ...device(), vibrationActuator: playEffect && { playEffect, reset: rejected } };
    pad.poll([d], 1);
    pad.armFeedback(true);
    pad.contact(12);
    d.buttons[5].pressed = true;
    pad.poll([d], 2);
    expect(p.sample(2).strike?.shot).toBe('serve');
    pad.cancel();
    await Promise.resolve();
  }
});

it.each([1, 2, 4])('keeps a prepared target and trim through a %i-report spring return', reports => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  const d = device();
  pad.poll([d], 1);
  d.axes = [0, 0, -.6, .6];
  d.buttons[6].value = .8;
  d.buttons[5].pressed = true;
  pad.poll([d], 10);
  const target = p.sample(11);
  for (let i = 1; i <= reports; ++i) {
    const scale = 1 - i / reports;
    d.axes = [0, 0, -.6 * scale, .6 * scale];
    d.buttons[6].value = .8 * scale;
    pad.poll([d], 100 + i * 20 / reports);
  }
  expect(p.sample(120)).toMatchObject({ aim: { x: 0, y: 0 }, trim: 0 });
  d.buttons[5].pressed = false;
  pad.poll([d], 125);
  expect(p.sample(125).strike).toMatchObject({ aim: target.aim, trim: target.trim, time: 125 });
  d.buttons[5].pressed = true;
  pad.poll([d], 126);
  d.buttons[5].pressed = false;
  pad.poll([d], 127);
  expect(p.sample(127).strike).toMatchObject({ aim: { x: 0, y: 0 }, trim: 0 });
});

it.each(['strict', 'reverse', 'settle', 'renew', 'live'])(
  'uses deliberate adjustments instead of a stale spring peak (%s)', mode => {
    const p = new PlayerInput({ aimHoldMs: mode === 'strict' ? 0 : 32 });
    const pad = gamepadReader(p);
    const d = device();
    pad.poll([d], 1);
    d.axes[2] = 1;
    d.buttons[7].value = 1;
    d.buttons[5].pressed = true;
    pad.poll([d], 5);
    d.axes[2] = .4;
    d.buttons[7].value = .4;
    pad.poll([d], 60);
    if (mode === 'reverse' || mode === 'renew') {
      d.axes[2] = mode === 'reverse' ? -.7 : .7;
      d.buttons[7].value = mode === 'reverse' ? 0 : .7;
      d.buttons[6].value = mode === 'reverse' ? .7 : 0;
      pad.poll([d], 64);
    }
    const want = p.sample(65);
    const end = mode === 'settle' ? 140 : 70;
    d.buttons[5].pressed = false;
    pad.poll([mode === 'live' ? d : device()], end);
    const strike = p.sample(end).strike;
    expect(strike?.aim.x).toBe(mode === 'strict' ? 0 : want.aim.x);
    expect(strike?.trim).toBe(mode === 'strict' ? 0 : want.trim);
  });

it.each(['button', 'axis', 'spin'])('lets the spare claim gameplay despite a quarantined owner %s', kind => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  const owner = device();
  if (kind === 'button') owner.buttons[5].pressed = true;
  if (kind === 'axis') owner.axes[2] = 1;
  if (kind === 'spin') owner.buttons[6].value = 1;
  const spare = device(1);
  pad.poll([owner, spare], 1, true);
  spare.buttons[5].pressed = true;
  pad.poll([owner, spare], 2);
  expect(p.sample(2)).toMatchObject({ preparing: 'serve', aim: { x: 0 }, trim: 0 });
  spare.buttons[5].pressed = false;
  pad.poll([owner, spare], 3);
  expect(p.sample(3).strike?.shot).toBe('serve');
  pad.poll([device(), spare], 4);
  expect(p.sample(4).strike).toBeNull();
});

it('reports only actionable connection changes and waits for the last held input to clear', () => {
  const pad = gamepadReader(new PlayerInput());
  const d = device();
  expect(pad.status()).toBe('disconnected');
  pad.poll([d], 1);
  expect(pad.status()).toBe('ready');
  d.axes[0] = .7;
  d.buttons[5].pressed = true;
  pad.poll([d], 2, true);
  expect(pad.status()).toBe('held');
  d.buttons[5].pressed = false;
  pad.poll([d], 3);
  expect(pad.status()).toBe('held');
  d.axes[0] = 0;
  pad.poll([d], 4);
  expect(pad.status()).toBe('ready');
  pad.disconnect(0);
  expect(pad.status()).toBe('disconnected');
});

it.each([false, true])('reads each axis and button bank once per tick (handoff %s)', handoff => {
  const p = new PlayerInput({ trigger: 'press' });
  const pad = gamepadReader(p);
  const counts = [0, 0, 0, 0];
  const pads = [0, 1].slice(0, handoff ? 2 : 1).map(index => {
    const d = device(index);
    return {
      ...d,
      get axes() { counts[2 * index]++; return d.axes; },
      get buttons() { counts[2 * index + 1]++; return d.buttons; },
    };
  });
  pad.poll(pads, 1);
  const active = pads.at(-1)!;
  active.buttons[5].pressed = true;
  active.buttons[7].value = 1;
  active.axes[2] = 1;
  counts.fill(0);
  pad.poll(pads, 2);
  expect(p.sample(2).strike).toMatchObject({ shot: 'serve', trim: 1, aim: { x: .88 } });
  expect(counts).toEqual(handoff ? [1, 1, 1, 1] : [1, 1, 0, 0]);
});

it('uses the settled pressure and aim after an earlier adjustment and a later spring return', () => {
  const p = new PlayerInput();
  const pad = gamepadReader(p);
  const d = device();
  pad.poll([d], 0);
  d.buttons[5].pressed = true;
  function adjust(value: number, time: number) {
    d.axes[2] = d.buttons[7].value = value;
    pad.poll([d], time);
    return p.sample(time);
  }
  adjust(1, 5);
  adjust(.65, 15);
  const settled = adjust(.65, 160);
  adjust(.3, 170);
  d.buttons[5].pressed = false;
  expect(adjust(0, 180).strike).toMatchObject({ aim: settled.aim, trim: settled.trim });
});
