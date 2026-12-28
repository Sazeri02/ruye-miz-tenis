import { eventTime } from './eventTime';
import styles from './touch.css?inline';
import { shapeAim, type PlayerInput, type Shot, type Stick } from './input';
import { movement, placement, shotAxis } from './touchAxes';

/** First thumb positions the player. Drag a shot with the second to place it, then lift. */
export function mountTouch(input: PlayerInput, host: HTMLElement, leftHanded = false) {
  const doc = host.ownerDocument;
  const win = doc.defaultView!;
  const clock = win.performance;
  const timestamp = (e: Event) => eventTime(e.timeStamp, clock);
  // Capture before hit testing or DOM writes so gesture work cannot
  // expand the stationary service allowance.
  function edge(e: Event) {
    const received = clock.now();
    return { time: eventTime(e.timeStamp, clock, received), received };
  }
  const panel = doc.createElement('div');
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Table tennis controls');
  const style = doc.createElement('style');
  style.textContent = styles;
  panel.className = 'tt-touch';
  panel.classList.toggle('tt-touch-left', leftHanded);
  panel.append(style);
  const movePad = doc.createElement('div');
  movePad.setAttribute('role', 'img');
  movePad.setAttribute('aria-label', 'Drag to move');
  const moveLabel = doc.createElement('span');
  moveLabel.textContent = 'Move';
  moveLabel.className = 'tt-touch-move-label';
  movePad.append(moveLabel);
  movePad.className = 'tt-touch-move';
  const marker = doc.createElement('span');
  marker.className = 'tt-touch-marker';
  movePad.append(marker);
  const shots = doc.createElement('div');
  shots.className = 'tt-touch-shots';
  const auxiliary = doc.createElement('div');
  auxiliary.className = 'tt-touch-aux';
  const spin = doc.createElement('div');
  spin.className = 'tt-touch-spin';
  spin.setAttribute('role', 'group');
  spin.setAttribute('aria-label', 'Spin adjustment');
  auxiliary.append(movePad);
  panel.append(auxiliary, spin, shots);
  host.append(panel);
  const neutral = () => ({ x: 0, y: 0 });
  let move = neutral(), aim = neutral();
  type Contact = { id: number; rect: DOMRect };
  let moving: Contact | null = null;
  let placing: (Contact & { previous: Stick }) | null = null;
  let pressing: number | null = null;
  let held: HTMLElement | null = null;
  let activationKey: string | null = null;
  let origin: Stick = neutral();
  let radius = 1;
  let aborting = false;
  let trim = 0;
  const spinButtons: HTMLButtonElement[] = [];
  const tap = input.tuning.trigger === 'press';
  if (!tap) shots.style.setProperty('--tt-charge', input.tuning.chargeMs + 'ms');
  const aimPad = doc.createElement('button');
  let renderedMove: Stick | undefined, renderedAim: Stick | undefined;
  let renderedTrim: number | undefined;
  // A previous Tab stop would otherwise consume Space and movement keys
  // after a pointer takes over. Keep focus for a live Enter/Space hold.
  function claimPointer(e: PointerEvent) {
    e.preventDefault();
    const focused = doc.activeElement;
    if (!activationKey && focused instanceof win.HTMLButtonElement && panel.contains(focused)) {
      focused.blur();
    }
  }
  if (tap) {
    aimPad.className = 'tt-touch-place';
    aimPad.textContent = 'Place';
    aimPad.type = 'button';
    aimPad.onclick = e => {
      if (e.detail || !input.accepts(timestamp(e))) return;
      aim = neutral();
      sync();
    };
    aimPad.setAttribute('aria-label', 'Tap to set placement');
    aimPad.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown ArrowLeft ArrowRight Home');
    aimPad.onkeydown = e => {
      if (!input.accepts(timestamp(e)) || e.defaultPrevented || e.isComposing ||
          e.altKey || e.ctrlKey || e.metaKey) return;
      const step = (v: number, d: number) => Math.max(-1, Math.min(1, v + d / 3));
      switch (e.key) {
        case 'ArrowLeft': aim = { ...aim, x: step(aim.x, -1) }; break;
        case 'ArrowRight': aim = { ...aim, x: step(aim.x, 1) }; break;
        case 'ArrowUp': aim = { ...aim, y: step(aim.y, 1) }; break;
        case 'ArrowDown': aim = { ...aim, y: step(aim.y, -1) }; break;
        case 'Home': aim = neutral(); break;
        default: return;
      }
      e.preventDefault();
      sync();
    };
    aimPad.onpointerdown = e => {
      checkLayout();
      if (placing || e.button !== 0 || !input.accepts(timestamp(e))) return;
      claimPointer(e);
      aimPad.setPointerCapture(e.pointerId);
      placing = { id: e.pointerId, rect: aimPad.getBoundingClientRect(), previous: aim };
      position(e);
    };
    aimPad.onpointerup = e => {
      checkLayout();
      if (e.pointerId !== placing?.id) return;
      position(e);
      placing = null;
    };
    auxiliary.prepend(aimPad);
  }
  for (const [value, label] of [[-1, 'Back'], [0, 'Base'], [1, 'Top']] as const) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.setAttribute('aria-label', value === 0 ? 'Base spin' : label + 'spin');
    button.dataset.spin = String(value);
    const icon = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 16');
    icon.setAttribute('aria-hidden', 'true');
    const glyph = doc.createElementNS(icon.namespaceURI, 'path');
    glyph.setAttribute('d', value === 0
      ? 'M6 6H18M6 10H18'
      : 'M6 12A7 7 0 1 1 18 12M18 8V12H22');
    icon.append(glyph);
    button.prepend(icon);
    function select(e: Event) {
      if (!input.accepts(timestamp(e))) return;
      trim = value;
      sync();
    }
    // A second finger need not generate a click. Apply trim on contact so
    // a shot on another finger can use it before either pointer lifts.
    button.onpointerdown = e => {
      if (e.button !== 0) return;
      claimPointer(e);
      select(e);
    };
    button.onclick = e => {
      // Only keyboard and assistive activations lack a pointer edge.
      if (!e.detail) select(e);
    };
    spinButtons.push(button);
    spin.append(button);
  }

  function showTarget(target: HTMLElement) {
    // Both modes show the touch command after the dead zone, response
    // curve and margin. The dot is not a predicted landing position.
    const shaped = shapeAim(aim.x, aim.y, input.tuning);
    const scale = 1 - input.tuning.margin;
    const x = shaped.x * scale, y = shaped.y * scale;
    target.style.setProperty('--aim-x', 50 + x * 40 + '%');
    target.style.setProperty('--aim-y', 50 - y * 38 + '%');
    if (tap) {
      aimPad.classList.toggle('tt-touch-target', !!(x || y));
      const width = x < -0.1 ? 'Left' : x > 0.1 ? 'Right' : 'Centre';
      const depth = y < -0.1 ? 'short' : y > 0.1 ? 'deep' : 'middle distance';
      aimPad.setAttribute('aria-description', width + ', ' + depth);
    }
  }

  function sync() {
    input.analog('touch', move, aim, trim);
    if (renderedMove !== move) {
      renderedMove = move;
      movePad.classList.toggle('tt-touch-moving', moving !== null);
      marker.style.transform = 'translate(' + move.x * 110 + '%, ' + -move.y * 110 + '%)';
    }
    const target = tap ? aimPad : held;
    if (target && renderedAim !== aim) {
      renderedAim = aim;
      showTarget(target);
    }
    if (renderedTrim !== trim) {
      renderedTrim = trim;
      spinButtons.forEach((button, i) => button.setAttribute('aria-pressed', String(trim === i - 1)));
    }
  }
  function resetShot() {
    held?.classList.remove('tt-touch-held', 'tt-touch-placing', 'tt-touch-abort');
    aborting = false;
    held = null;
    activationKey = null;
    pressing = null;
    if (!tap) aim = neutral();
    sync();
  }
  function cancel() {
    input.cancel('touch');
    moving = null;
    placing = null;
    trim = 0;
    aim = neutral();
    move = neutral();
    resetShot();
  }
  // Even a resize within a breakpoint can move the controls under a
  // captured finger. Keep the selected spin and completed tap placement.
  const landscape = win.matchMedia('(orientation: landscape)');
  const side = win.matchMedia(
    '(orientation: portrait) and (min-height: 440px) and (max-height: 740px)');
  // In a very short landscape window the normal spin row sits behind
  // the scoreboard. Use the same three-row layout as a square window.
  const compact = win.matchMedia('(max-height: 279px), (max-width: 439px) and (max-height: 439px)');
  const layout = () => compact.matches ? 'compact' : landscape.matches ? 'landscape' :
    side.matches ? 'side' : 'portrait';
  let current = layout();
  let width = win.innerWidth, height = win.innerHeight;
  function applyLayout() {
    panel.classList.toggle('tt-touch-side', current === 'side');
    panel.classList.toggle('tt-touch-compact', current === 'compact');
  }
  applyLayout();
  function checkLayout() {
    const next = layout();
    const w = win.innerWidth, h = win.innerHeight;
    if (current === next && width === w && height === h) return;
    width = w;
    height = h;
    current = next;
    applyLayout();
    if (pressing === null && !moving && !placing) return;
    input.cancel('touch');
    if (placing) aim = placing.previous;
    placing = null;
    moving = null;
    move = neutral();
    resetShot();
  }
  landscape.addEventListener('change', checkLayout);
  side.addEventListener('change', checkLayout);
  compact.addEventListener('change', checkLayout);
  win.addEventListener('resize', checkLayout);
  function aimShot(e: PointerEvent) {
    const inward = (origin.x - e.clientX) * (leftHanded ? -1 : 1);
    aborting = inward > radius * 2.5;
    aim = {
      x: shotAxis(e.clientX - origin.x, origin.x, width, radius),
      y: -shotAxis(e.clientY - origin.y, origin.y, height, radius),
    };
  }
  function position(e: PointerEvent) {
    if (e.pointerId === moving?.id) {
      move = movement(e, moving.rect);
    } else if (e.pointerId === placing?.id) {
      const next = placement(e, placing.rect);
      if (next.x === aim.x && next.y === aim.y) return;
      aim = next;
    } else if (!tap && e.pointerId === pressing) {
      // A deliberate long slide towards the centre aborts on lift.
      aimShot(e);
      held?.classList.toggle('tt-touch-abort', aborting);
    } else return;
    sync();
  }
  function abort(e: PointerEvent) {
    if (e.pointerId === pressing) {
      input.cancel('touch');
      resetShot();
    } else if (e.pointerId === moving?.id) {
      moving = null;
      move = neutral();
      sync();
    } else if (e.pointerId === placing?.id) {
      aim = placing.previous;
      placing = null;
      sync();
    }
  }
  // Resize notifications can trail the next pointer edge. Take the
  // physical and receipt times before checking viewport geometry.
  function shotEdge(e: PointerEvent) {
    const timing = edge(e);
    checkLayout();
    return timing;
  }
  panel.onpointercancel = panel.onlostpointercapture = abort;
  panel.onpointermove = position;
  panel.oncontextmenu = e => e.preventDefault();
  movePad.onpointerdown = e => {
    checkLayout();
    if (moving !== null || e.button !== 0 || !input.accepts(timestamp(e))) return;
    claimPointer(e);
    movePad.setPointerCapture(e.pointerId);
    moving = { id: e.pointerId, rect: movePad.getBoundingClientRect() };
    position(e);
  };
  movePad.onpointerup = abort;
  const labels: Record<Shot, string> = {
    block: 'Block', push: 'Push', serve: 'Serve', loop: 'Loop', drive: 'Drive', smash: 'Smash',
  };
  const choices = new Map<Shot, HTMLButtonElement>();
  let permitted: ((shot: Shot) => boolean) | undefined;
  function restrictShots(allowed: (shot: Shot) => boolean) {
    if (allowed === permitted) return;
    permitted = allowed;
    for (const [shot, button] of choices) {
      const disabled = !allowed(shot);
      button.setAttribute('aria-disabled', String(disabled));
      button.tabIndex = disabled ? -1 : 0;
      // A finger still resting on a tap-mode service must not occupy
      // the shot channel after the toss. Retain movement, trim and tap aim.
      if (disabled && held === button) {
        input.cancel('touch');
        resetShot();
      }
      // A retired shot must not keep consuming WASD during the next phase.
      if (disabled && doc.activeElement === button) button.blur();
    }
  }
  for (const shot of Object.keys(labels) as Shot[]) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = labels[shot];
    choices.set(shot, button);
    function stroke({ time, received }: ReturnType<typeof edge>, down: boolean) {
      if (Number.isFinite(time)) input.button('touch', shot, shot, down, time, received);
      else if (!down) input.cancel('touch');
    }
    button.onkeydown = e => {
      const key = edge(e);
      // A focused HTML button synthesizes another click on every Enter repeat.
      if (e.key !== 'Enter' && e.key !== ' ') return;
      if (e.repeat) e.preventDefault();
      if (tap || e.defaultPrevented || e.isComposing || e.altKey || e.metaKey || e.ctrlKey) return;
      e.preventDefault();
      if (permitted?.(shot) === false || held || !input.accepts(key.time)) return;
      held = button;
      activationKey = e.key;
      button.classList.add('tt-touch-held');
      stroke(key, true);
    };
    button.onkeyup = e => {
      if (held !== button || activationKey !== e.key) return;
      e.preventDefault();
      stroke(edge(e), false);
      resetShot();
    };
    button.onblur = () => {
      if (held !== button || !activationKey) return;
      input.cancel('touch');
      resetShot();
    };
    button.onpointerdown = e => {
      const press = shotEdge(e);
      if (e.button !== 0) return;
      // Pointer focus on an unavailable shot would consume the next Space.
      claimPointer(e);
      if (permitted?.(shot) === false || held || !input.accepts(press.time)) return;
      if (!tap) {
        origin = { x: e.clientX, y: e.clientY };
        radius = Math.max(40, Math.min(68, button.clientWidth * 0.8));
        // The visual hold timer follows the physical press, including
        // time already spent waiting for the event to be dispatched.
        button.style.setProperty('--tt-delay', Math.min(0, press.time - press.received) + 'ms');
      }
      button.setPointerCapture(e.pointerId);
      pressing = e.pointerId;
      held = button;
      button.classList.add('tt-touch-held');
      button.classList.toggle('tt-touch-placing', !tap);
      if (!tap) sync();
      stroke(press, true);
    };
    button.onpointerup = e => {
      const release = shotEdge(e);
      if (pressing !== e.pointerId) return;
      if (!tap) {
        // A quick flick can finish between move events. Sample its endpoint
        // before committing, without repainting a marker about to disappear.
        aimShot(e);
        if (aborting) return abort(e);
        input.analog('touch', move, aim, trim);
      }
      stroke(release, false);
      resetShot();
    };
    button.onclick = e => {
      // Keyboard and assistive technology activation has no pointer contact.
      const click = edge(e);
      if (e.detail && doc.activeElement === button) button.blur();
      if (permitted?.(shot) === false || e.detail || held || !input.accepts(click.time)) return;
      stroke(click, true);
      stroke(click, false);
    };
    shots.append(button);
  }
  sync();
  return {
    cancel,
    restrictShots,
    dispose() {
      win.removeEventListener('resize', checkLayout);
      landscape.removeEventListener('change', checkLayout);
      side.removeEventListener('change', checkLayout);
      compact.removeEventListener('change', checkLayout);
      cancel();
      panel.remove();
    },
  };
}
