import { eventTime } from './eventTime';
import styles from './touch.css?inline';
import { shapeAim, type PlayerInput, type Shot, type Stick } from './input';

/** First thumb positions the player. Drag a shot with the second to place it, then lift. */
export function mountTouch(input: PlayerInput, host: HTMLElement, leftHanded = false) {
  const doc = host.ownerDocument;
  const clock = doc.defaultView!.performance;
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
  let moving: number | null = null;
  let pressing: number | null = null;
  let held: HTMLElement | null = null;
  let activationKey: string | null = null;
  let origin: Stick = neutral();
  let radius = 1;
  let aborting = false;
  let trim = 0;
  const spinButtons: HTMLButtonElement[] = [];
  const tap = input.tuning.trigger === 'press';
  const aimPad = doc.createElement('button');
  let renderedAim: Stick | undefined;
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
      if (e.button !== 0 || !input.accepts(timestamp(e))) return;
      e.preventDefault();
      const rect = aimPad.getBoundingClientRect();
      aim = { x: 2 * (e.clientX - rect.left) / rect.width - 1,
        y: 1 - 2 * (e.clientY - rect.top) / rect.height };
      sync();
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
    // Pointer selection must leave keyboard gameplay active. Preserve focus for
    // Tab, Enter and assistive technology which activate without a pointer.
    button.onpointerdown = e => { if (e.button === 0) e.preventDefault(); };
    button.onclick = e => {
      if (!input.accepts(timestamp(e))) return;
      if (e.detail && doc.activeElement === button) button.blur();
      trim = value;
      sync();
    };
    spinButtons.push(button);
    spin.append(button);
  }
  function travel(delta: number, start: number, size: number) {
    // Reserve a few pixels for the system gesture area on a narrow screen.
    const space = (delta < 0 ? start : size - start) - 6;
    return Math.max(-1, Math.min(1, delta / Math.max(12, Math.min(radius, space))));
  }

  function sync() {
    movePad.classList.toggle('tt-touch-moving', moving !== null);
    marker.style.transform = 'translate(' + move.x * 110 + '%, ' + -move.y * 110 + '%)';
    if (held && !tap) {
      held.style.setProperty('--aim-x', 50 + 36 * aim.x + '%');
      held.style.setProperty('--aim-y', 50 - 33 * aim.y + '%');
    }
    if (tap && renderedAim !== aim) {
      renderedAim = aim;
      // Display this surface's selected target after dead zone, response
      // curve and margin. Keep the neutral label clear of the marker.
      const shaped = shapeAim(aim.x, aim.y, input.tuning);
      const scale = 1 - input.tuning.margin;
      const x = shaped.x * scale, y = shaped.y * scale;
      aimPad.classList.toggle('tt-touch-target', !!(x || y));
      aimPad.style.setProperty('--aim-x', 50 + x * 40 + '%');
      aimPad.style.setProperty('--aim-y', 50 - y * 38 + '%');
      const width = x < -0.1 ? 'Left' : x > 0.1 ? 'Right' : 'Centre';
      const depth = y < -0.1 ? 'short' : y > 0.1 ? 'deep' : 'middle distance';
      aimPad.setAttribute('aria-description', width + ', ' + depth);
    }
    spinButtons.forEach((button, i) => {
      const selected = trim === i - 1;
      if (button.getAttribute('aria-pressed') === String(selected)) return;
      button.setAttribute('aria-pressed', String(selected));
    });
    input.analog('touch', move, aim, trim);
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
    trim = 0;
    aim = neutral();
    move = neutral();
    resetShot();
  }
  // Rotation or a height breakpoint moves the grid. Reject the old
  // gesture without discarding the selected spin or tap-mode placement.
  const landscape = doc.defaultView!.matchMedia('(orientation: landscape)');
  const side = doc.defaultView!.matchMedia(
    '(orientation: portrait) and (min-height: 440px) and (max-height: 740px)');
  const compact = doc.defaultView!.matchMedia('(orientation: portrait) and (max-height: 439px)');
  const layout = () => landscape.matches ? 'landscape' :
    side.matches ? 'side' : compact.matches ? 'compact' : 'portrait';
  let current = layout();
  function applyLayout() {
    panel.classList.toggle('tt-touch-side', current === 'side');
    panel.classList.toggle('tt-touch-compact', current === 'compact');
  }
  applyLayout();
  function checkLayout() {
    const next = layout();
    if (current === next) return;
    current = next;
    applyLayout();
    if (pressing === null && moving === null) return;
    input.cancel('touch');
    moving = null;
    move = neutral();
    resetShot();
  }
  landscape.addEventListener('change', checkLayout);
  side.addEventListener('change', checkLayout);
  compact.addEventListener('change', checkLayout);
  function position(e: PointerEvent) {
    if (e.pointerId === moving) {
      const rect = movePad.getBoundingClientRect();
      const x = (e.clientX - rect.left) * 2 / rect.width - 1;
      const y = 1 - (e.clientY - rect.top) * 2 / rect.height;
      const length = Math.max(1, Math.hypot(x, y));
      move = { x: x / length, y: y / length };
    } else if (!tap && e.pointerId === pressing) {
      // A deliberate long slide towards the centre aborts on lift.
      const inward = (origin.x - e.clientX) * (leftHanded ? -1 : 1);
      aborting = inward > radius * 2.5;
      held?.classList.toggle('tt-touch-abort', aborting);
      aim = {
        x: travel(e.clientX - origin.x, origin.x, doc.documentElement.clientWidth),
        y: -travel(e.clientY - origin.y, origin.y, doc.documentElement.clientHeight),
      };
    } else return;
    sync();
  }
  function abort(e: PointerEvent) {
    if (e.pointerId === pressing) {
      input.cancel('touch');
      resetShot();
    } else if (e.pointerId === moving) {
      moving = null;
      move = neutral();
      sync();
    }
  }
  // A queued media query change may arrive after the next pointer event.
  panel.addEventListener('pointerdown', checkLayout, true);
  panel.addEventListener('pointerup', checkLayout, true);
  panel.onpointercancel = panel.onlostpointercapture = abort;
  panel.onpointermove = position;
  panel.oncontextmenu = e => e.preventDefault();
  movePad.onpointerdown = e => {
    if (moving !== null || e.button !== 0 || !input.accepts(timestamp(e))) return;
    e.preventDefault();
    movePad.setPointerCapture(e.pointerId);
    moving = e.pointerId;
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
      const press = edge(e);
      if (e.button !== 0) return;
      // Pointer focus on an unavailable shot would consume the next Space.
      e.preventDefault();
      if (permitted?.(shot) === false || held || !input.accepts(press.time)) return;
      if (!tap) {
        origin = { x: e.clientX, y: e.clientY };
        radius = Math.max(40, Math.min(68, button.clientWidth * 0.8));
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
      if (pressing !== e.pointerId) return;
      const release = edge(e);
      position(e);
      if (aborting) return abort(e);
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
      landscape.removeEventListener('change', checkLayout);
      side.removeEventListener('change', checkLayout);
      compact.removeEventListener('change', checkLayout);
      cancel();
      panel.remove();
    },
  };
}
