/** Input uses monotonic milliseconds. Positive X is right, positive Y is forward. */
export type Stick = { x: number; y: number };
export type Source = 'keyboard' | 'gamepad' | 'touch';
export type Shot = 'drive' | 'loop' | 'push' | 'block' | 'smash' | 'serve';
export type Action = Shot | 'left' | 'right' | 'forward' | 'back' |
  'aimLeft' | 'aimRight' | 'deep' | 'short' | 'backspin' | 'topspin' | 'precision' | 'cancel';

export interface Tuning {
  /** Aim compression towards centre, never automatic ball tracking. */
  margin: number;
  /** Proportion of available charge range controlled by forward/back aim. */
  depthPower: number;
  /** Retain a released direction for one stroke, never for movement. */
  aimHoldMs: number;
  deadZone: number;
  /** Independent gamepad calibration. Both default to the shared radial dead zone. */
  padMoveDeadZone?: number;
  padAimDeadZone?: number;
  triggerDeadZone: number;
  response: number;
  /** Maximum age of a strike while waiting for the next simulation step. */
  bufferMs: number;
  /** Separate deadline for initiating a toss while the ball is stationary. */
  serveBufferMs: number;
  chargeMs: number;
  trigger: 'press' | 'release';
  tapPower: number;
}

export const defaults: Readonly<Tuning> = Object.freeze({
  margin: 0.12, depthPower: 0.25, aimHoldMs: 32, deadZone: 0.14, triggerDeadZone: 0.05, response: 1.35,
  bufferMs: 75, serveBufferMs: 250, chargeMs: 360, trigger: 'release', tapPower: 0.6,
});

const clamp = (v: number, min = -1, max = 1) =>
  Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : min <= 0 ? 0 : min;

export function settings(options: Partial<Tuning> = {}): Required<Tuning> {
  const t = { ...defaults, ...options };
  const deadZone = clamp(t.deadZone, 0, 0.6);
  return {
    margin: clamp(t.margin, 0, 0.5),
    aimHoldMs: clamp(t.aimHoldMs, 0, 1500),
    depthPower: clamp(t.depthPower, 0, 0.5),
    triggerDeadZone: clamp(t.triggerDeadZone, 0, 0.5),
    deadZone,
    padMoveDeadZone: clamp(t.padMoveDeadZone ?? deadZone, 0, 0.6),
    padAimDeadZone: clamp(t.padAimDeadZone ?? deadZone, 0, 0.6),
    response: clamp(t.response, 0.5, 3),
    bufferMs: clamp(t.bufferMs, 0, 150),
    serveBufferMs: clamp(t.serveBufferMs, 0, 400),
    chargeMs: clamp(t.chargeMs, 100, 1500),
    trigger: t.trigger === 'press' ? 'press' : 'release',
    tapPower: clamp(t.tapPower, 0, 1),
  };
}

export function shapeStick(x: number, y: number, tuning = defaults, deadZone = tuning.deadZone): Stick {
  x = clamp(x);
  y = clamp(y);
  const length = Math.hypot(x, y);
  if (length <= deadZone) return { x: 0, y: 0 };
  const gain = ((Math.min(1, length) - deadZone) / (1 - deadZone)) ** tuning.response / length;
  return { x: x ? x * gain : 0, y: y ? y * gain : 0 };
}

/** Project the stick rim onto the rectangular set of reachable table targets. */
export function shapeAim(x: number, y: number, tuning = defaults, deadZone = tuning.deadZone): Stick {
  const stick = shapeStick(x, y, tuning, deadZone);
  const peak = Math.max(Math.abs(stick.x), Math.abs(stick.y));
  if (!peak) return stick;
  const radius = Math.hypot(stick.x, stick.y);
  return { x: clamp(stick.x / peak * radius), y: clamp(stick.y / peak * radius) };
}

const neutral = () => ({ x: 0, y: 0 });
// Recognize a short radial return to centre. A deliberate turn or renewed
// pressure starts a different selection, even before the stick goes neutral.
function returning(from: Stick, to: Stick) {
  const a = from.x * from.x + from.y * from.y;
  const b = to.x * to.x + to.y * to.y;
  const dot = from.x * to.x + from.y * to.y;
  return b < a && dot > 0 && dot * dot >= 0.9 * a * b;
}

const channel = () => ({
  keys: new Map<string, Action>(), move: neutral(), aim: neutral(), trim: 0,
  spring: null as null | { time: number; start: Stick; aim: Stick },
  trimSpring: null as null | { time: number; trim: number },
  mx: 0, my: 0, ax: 0, ay: 0, usedAim: false, usedTrim: false, peakTrim: 0,
});
const directions: readonly Action[] = ['deep', 'short', 'aimLeft', 'aimRight'];
const shots: readonly Action[] = ['drive', 'loop', 'push', 'block', 'smash', 'serve'];
export function isShot(action: Action): action is Shot {
  return shots.includes(action);
}

type Stroke = { source: Source; id: string; shot: Shot; start: number };
type Target = { aim: Stick; trim: number };
export type Strike = Target & { shot: Shot; power: number; time: number; source: Source };
/** Last stroke evaluated at a simulation poll. No device IDs or raw events. */
export interface InputTiming {
  source: Source;
  shot: Shot;
  outcome: 'delivered' | 'expired';
  dispatchMs: number;
  pollMs: number;
  budgetMs: number;
}

export interface InputMetrics {
  delivered: number;
  expired: number;
  superseded: number;
  lastAgeMs: number;
  maxAgeMs: number;
}

export type Intent = Target & {
  move: Stick;
  preparing: Shot | null;
  charge: number;
  strike: Strike | null;
};

function strongest(a: Stick, b: Stick): Stick {
  return b.x * b.x + b.y * b.y > a.x * a.x + a.y * a.y ? b : a;
}

/** One active backswing and at most one pending strike per player. */
export class PlayerInput {
  readonly tuning: Readonly<Required<Tuning>>;
  private devices = { keyboard: channel(), gamepad: channel(), touch: channel() };
  private counters: InputMetrics = { delivered: 0, expired: 0, superseded: 0, lastAgeMs: 0, maxAgeMs: 0 };
  /** Event-to-poll timings, excluding engine and display latency. */
  metrics(): Readonly<InputMetrics> { return { ...this.counters }; }

  private lastTiming: InputTiming | null = null;
  timing(): Readonly<InputTiming> | null {
    return this.lastTiming && { ...this.lastTiming };
  }

  private active: Stroke | null = null;
  // A polled gamepad can report a press older than a keyboard/touch edge
  // already processed this frame. Keep the decision time even after sampling.
  private decisionAt = -Infinity;
  private allowed: (shot: Shot) => boolean = () => true;
  private resumedAt = -Infinity;
  /** Events queued while a modal had focus cannot initiate play on its dismissal. */
  resume(time: number) {
    this.cancel();
    this.resumedAt = time;
  }

  accepts(time: number) {
    return Number.isFinite(time) && time >= this.resumedAt;
  }
  private receivedAt = 0;
  private pending: (Strike & { expires: number }) | null = null;
  private releasedTrim: { source: Source; time: number; trim: number } | null = null;
  private releasedAim: { source: Source; time: number; aim: Stick } | null = null;
  private axes: (Target & { move: Stick }) | null = null;

  constructor(options?: Partial<Tuning>) {
    this.tuning = Object.freeze(settings(options));
  }

  // A held direction can steer successive strokes. Once it lifts, its
  // release must not also arm the sequential shortcut for the next stroke.
  private consumeModifiers() {
    if (this.tuning.trigger !== 'press') return;
    for (const device of Object.values(this.devices)) {
      device.usedAim = device.usedTrim = true;
    }
  }

  // Sequential tap users can release a modifier before reaching the shot.
  // In hold mode only a modifier released during the backswing qualifies.
  private rememberSpin(source: Source) {
    return this.tuning.aimHoldMs > 0 && (this.tuning.trigger === 'press' || this.active?.source === source);
  }

  // A short return to neutral can span several physical reports. In hold
  // mode the gesture must belong to this backswing, never a previous one.
  private quickReturn(start: number, end: number) {
    if (this.tuning.trigger === 'press') return end - start <= 50;
    return this.active?.source === 'gamepad' && start >= this.active.start &&
      end - start <= Math.min(50, this.tuning.aimHoldMs);
  }

  analog(source: Source, move: Stick, aim: Stick, trim = 0, observed?: number) {
    const device = this.devices[source];
    // Physical devices often report identical readings on several simulation ticks.
    if (device.mx !== move.x || device.my !== move.y) {
      device.mx = move.x;
      device.my = move.y;
      const dead = source === 'gamepad' ? this.tuning.padMoveDeadZone : this.tuning.deadZone;
      device.move = shapeStick(move.x, move.y, this.tuning, dead);
      this.axes = null;
    }
    if (device.ax !== aim.x || device.ay !== aim.y) {
      device.ax = aim.x;
      device.ay = aim.y;
      const dead = source === 'gamepad' ? this.tuning.padAimDeadZone : this.tuning.deadZone;
      const next = shapeAim(aim.x, aim.y, this.tuning, dead);
      if (source === 'gamepad' && observed !== undefined && this.tuning.aimHoldMs) {
        if (next.x || next.y) {
          if (!device.aim.x && !device.aim.y) device.usedAim = false;
          if (device.spring && !this.quickReturn(device.spring.time, observed)) device.spring = null;
          if ((this.tuning.trigger === 'press' || this.active?.source === source) &&
              returning(device.aim, next) && (!device.spring || returning(device.spring.start, next))) {
            device.spring ??= { time: observed, start: device.aim, aim: this.controls().aim };
          } else device.spring = null;
          if (this.releasedAim?.source === source) this.releasedAim = null;
        } else {
          if (!device.usedAim && (device.aim.x || device.aim.y)) {
            // Retain the target before a brief spring return, but let a
            // smaller deliberate hold take precedence when the user settles.
            const peak = device.spring;
            const target = peak && this.quickReturn(peak.time, observed) ? peak.aim : this.controls().aim;
            this.releasedAim = { source, time: observed, aim: target };
          }
          device.spring = null;
        }
      }
      device.aim = next;
      this.axes = null;
    }
    trim = clamp(trim);
    if (device.trim !== trim) {
      if (source === 'gamepad' && observed !== undefined) {
        if (trim) {
          this.releasedTrim = null;
          if (this.tuning.trigger === 'release' && this.active?.source === source &&
              device.trim * trim > 0 && Math.abs(trim) < Math.abs(device.trim)) {
            if (!device.trimSpring || !this.quickReturn(device.trimSpring.time, observed)) {
              device.trimSpring = { time: observed, trim: device.trim };
            }
          } else device.trimSpring = null;
          if (device.trim * trim <= 0) {
            device.usedTrim = false;
            device.peakTrim = trim;
          } else if (Math.abs(trim) > Math.abs(device.peakTrim)) device.peakTrim = trim;
        } else if (device.trim && !device.usedTrim && this.rememberSpin(source)) {
          const peak = device.trimSpring;
          const value = this.tuning.trigger === 'press' ? device.peakTrim :
            peak && this.quickReturn(peak.time, observed) ? peak.trim : device.trim;
          this.releasedTrim = { source, time: observed, trim: value };
        }
      }
      device.trim = trim;
      this.axes = null;
    }
  }

  /** IDs identify physical buttons, so multiple bindings can share one action. */
  button(source: Source, id: string, action: Action, down: boolean, time: number, received = time) {
    if (!this.accepts(time)) return;
    this.axes = null;
    const device = this.devices[source];
    const keys = device.keys;
    if (down) {
      if (keys.has(id)) return;
      keys.set(id, action);
      if (action === 'cancel') {
        if (time < this.decisionAt) return;
        this.decisionAt = time;
        this.active = null;
        this.pending = null;
        this.consumeModifiers();
        this.releasedAim = null;
        this.releasedTrim = null;
        return;
      }
      if (directions.includes(action) || action === 'precision') {
        device.usedAim = false;
        this.releasedAim = null;
      }
      if (action === 'topspin' || action === 'backspin') {
        device.usedTrim = false;
        this.releasedTrim = null;
      }
      if (!isShot(action) || !this.allowed(action)) return;
      if (time < this.decisionAt) {
        this.counters.superseded++;
        return;
      }
      this.decisionAt = time;
      const stroke = { source, id, shot: action, start: time };
      if (this.tuning.trigger === 'press') this.commit(stroke, time, received);
      else {
        device.spring = device.trimSpring = null;
        this.active = stroke;
      }
    } else {
      // Preserve the full chord on its first release, including diagonals.
      const affectsAim = directions.includes(action) ||
        (action === 'precision' && this.active?.source === source);
      if (!device.usedAim && keys.has(id) && affectsAim && this.tuning.aimHoldMs &&
          (!this.releasedAim || this.releasedAim.source !== source ||
            time - this.releasedAim.time > this.tuning.aimHoldMs)) {
        this.releasedAim = { source, time, aim: this.controls().aim };
      }
      if (!device.usedTrim && this.rememberSpin(source) && keys.has(id) &&
          (action === 'topspin' || action === 'backspin')) {
        this.releasedTrim = { source, time, trim: this.controls().trim };
      }
      keys.delete(id);
      this.axes = null;
      if (this.active?.source === source && this.active.id === id) {
        this.commit(this.active, time, received);
        this.active = null;
      }
    }
  }

  /** Aborted gestures, focus loss and disconnection must never count as releases. */
  cancel(source?: Source) {
    this.axes = null;
    if (source) this.devices[source] = channel();
    else this.devices = { keyboard: channel(), gamepad: channel(), touch: channel() };
    if (!source || this.releasedAim?.source === source) this.releasedAim = null;
    if (!source || this.releasedTrim?.source === source) this.releasedTrim = null;
    if (!source || this.active?.source === source) this.active = null;
    if (!source || this.pending?.source === source) this.pending = null;
  }

  /** Ignore illegal choices before they can displace a legal pending stroke. */
  restrictShots(allowed: (shot: Shot) => boolean) {
    this.allowed = allowed;
    if (this.active && !allowed(this.active.shot)) this.active = null;
    if (this.pending && !allowed(this.pending.shot)) this.pending = null;
  }

  private controls() {
    if (this.axes) return this.axes;
    const held = new Set<Action>();
    let move = neutral(), aim = neutral(), trim = 0;
    for (const device of Object.values(this.devices)) {
      for (const key of device.keys.values()) held.add(key);
      move = strongest(move, device.move);
      aim = strongest(aim, device.aim);
      if (Math.abs(device.trim) > Math.abs(trim)) trim = device.trim;
    }
    const axis = (positive: Action, negative: Action) => +held.has(positive) - +held.has(negative);
    const x = axis('right', 'left'), y = axis('forward', 'back');
    if (x || y) move = shapeStick(x, y, this.tuning);
    const ax = axis('aimRight', 'aimLeft'), ay = axis('deep', 'short');
    if (ax || ay) aim = { x: ax, y: ay };
    trim = axis('topspin', 'backspin') || trim;
    const range = (1 - this.tuning.margin) * (held.has('precision') ? 0.5 : 1);
    this.axes = { move, aim: { x: aim.x * range, y: aim.y * range }, trim };
    return this.axes;
  }

  private progress(stroke: Stroke, time: number) {
    return clamp((time - stroke.start) / this.tuning.chargeMs, 0, 1);
  }

  /** Read the chosen backswing without sampling or consuming a queued shot. */
  keyboardHold(time: number) {
    const stroke = this.active;
    return stroke?.source === 'keyboard'
      ? { code: stroke.id, shot: stroke.shot, progress: this.progress(stroke, time) } : null;
  }

  private charge(stroke: Stroke, time: number, depth: number) {
    const base = this.tuning.trigger === 'press' ? this.tuning.tapPower
      : 0.28 + 0.72 * this.progress(stroke, time);
    // Bias effort toward the selected depth while preserving charge ordering.
    // Neither contact distance nor opponent position enters this mapping.
    const trim = depth * this.tuning.depthPower;
    return base + trim * (trim > 0 ? 1 - base : base);
  }

  private commit(stroke: Stroke, time: number, received: number) {
    if (time < this.decisionAt) return;
    this.decisionAt = time;
    const live = this.controls();
    const recent = this.releasedAim;
    const aim = recent && recent.source === stroke.source && time >= recent.time &&
      time - recent.time <= this.tuning.aimHoldMs ? recent.aim : live.aim;
    const prior = this.releasedTrim;
    const trim = prior && !live.trim && prior.source === stroke.source &&
      this.tuning.aimHoldMs > 0 && time >= prior.time && time - prior.time <= this.tuning.aimHoldMs
      ? prior.trim : live.trim;
    this.consumeModifiers();
    this.releasedTrim = null;
    this.releasedAim = null;
    if (this.pending) {
      if (time > this.pending.expires) this.counters.expired++;
      else this.counters.superseded++;
    }
    // A stationary toss can tolerate bounded main-thread dispatch delay.
    // Keep physical edge timestamps for charge, ordering, latency and all returns.
    const { bufferMs, serveBufferMs } = this.tuning;
    const queued = serveBufferMs ? clamp(received - time, 0, 600) : 0;
    const ttl = stroke.shot === 'serve' ? serveBufferMs + queued : bufferMs;
    this.receivedAt = received;
    this.pending = { expires: time + ttl, shot: stroke.shot, source: stroke.source, aim: { ...aim }, trim,
      time, power: this.charge(stroke, time, aim.y) };
  }

  sample(time: number, onDecision?: (result: Readonly<InputTiming>) => void): Intent {
    let strike = null;
    if (this.pending && time >= this.pending.time) {
      const age = time - this.pending.time;
      const dispatchMs = clamp(this.receivedAt - this.pending.time, 0, age);
      this.lastTiming = {
        source: this.pending.source, shot: this.pending.shot,
        outcome: time <= this.pending.expires ? 'delivered' : 'expired',
        dispatchMs, pollMs: age - dispatchMs, budgetMs: this.pending.expires - this.pending.time,
      };
      if (time <= this.pending.expires) {
        strike = this.pending;
        this.counters.delivered++;
        this.counters.lastAgeMs = age;
        this.counters.maxAgeMs = Math.max(age, this.counters.maxAgeMs);
      } else this.counters.expired++;
      this.pending = null;
      onDecision?.({ ...this.lastTiming });
    }
    const { move, aim, trim } = this.controls();
    return { move: { ...move }, aim: { ...aim }, trim, preparing: this.active?.shot ?? null,
      charge: this.active ? this.charge(this.active, time, aim.y) : 0, strike };
  }
}
