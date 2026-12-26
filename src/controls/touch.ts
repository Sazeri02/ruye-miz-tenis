import type { PlayerInput, Shot, Stick } from './input';

/** First thumb positions the player. Drag a shot with the second to place it, then lift. */
export function mountTouch(input: PlayerInput, host: HTMLElement, leftHanded = false) {
  const doc = host.ownerDocument;
  const panel = doc.createElement('div');
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Table tennis controls');
  panel.style.cssText = `
    display:flex;justify-content:space-between;align-items:end;gap:6px;
    flex-direction:${leftHanded ? 'row-reverse' : 'row'};
    user-select:none;pointer-events:none;padding:4px;
    padding-bottom:max(4px,env(safe-area-inset-bottom));
  `;
  const movePad = doc.createElement('div');
  movePad.setAttribute('role', 'img');
  movePad.setAttribute('aria-label', 'Drag to move');
  movePad.textContent = 'Move';
  const surface = `touch-action:none;pointer-events:auto;color:white;background:rgba(12,26,40,.84);
    border:1px solid #94a9bc;font:600 13px system-ui;box-sizing:border-box;`;
  movePad.style.cssText = surface + `
    width:clamp(76px,26vw,140px);aspect-ratio:1;display:grid;
    place-items:center;border-radius:50%;position:relative;`;
  const marker = doc.createElement('span');
  marker.style.cssText = 'position:absolute;border-radius:50%;width:30%;height:30%;background:#cbe2fe55';
  movePad.append(marker);
  const shots = doc.createElement('div');
  shots.style.cssText = 'display:grid;gap:4px;grid-template-columns:repeat(3,clamp(54px,16vw,84px))';
  const auxiliary = doc.createElement('div');
  auxiliary.style.cssText = 'display:grid;gap:4px;justify-items:center';
  auxiliary.append(movePad);
  panel.append(auxiliary, shots);
  host.append(panel);
  const neutral = () => ({ x: 0, y: 0 });
  let move = neutral(), aim = neutral();
  let moving: number | null = null;
  let pressing: number | null = null;
  let held: HTMLElement | null = null;
  let origin: Stick = neutral();
  let radius = 1;
  let trim = 0;
  const spinButtons: HTMLButtonElement[] = [];
  const tap = input.tuning.trigger === 'press';
  const aimPad = doc.createElement('div');
  if (tap) {
    aimPad.style.cssText = surface + 'width:100%;height:76px;border-radius:6px;display:grid;place-items:center';
    aimPad.textContent = 'Place';
    aimPad.setAttribute('role', 'img');
    aimPad.setAttribute('aria-label', 'Tap to set placement');
    aimPad.onpointerdown = e => {
      if (e.button !== 0) return;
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
    button.style.cssText = surface + 'border-radius:8px;min-height:44px;padding:2px';
    button.onclick = () => { trim = value; sync(); };
    spinButtons.push(button);
    shots.append(button);
  }
  function travel(delta: number, start: number, size: number) {
    // Reserve a few pixels for the system gesture area on a narrow screen.
    const space = (delta < 0 ? start : size - start) - 6;
    return Math.max(-1, Math.min(1, delta / Math.max(12, Math.min(radius, space))));
  }

  function sync() {
    marker.style.transform = 'translate(' + move.x * 110 + '%, ' + -move.y * 110 + '%)';
    if (tap) {
      const x = 50 + aim.x * 45, y = 50 - aim.y * 45;
      aimPad.style.backgroundImage = 'radial-gradient(circle at ' + x + '% ' + y + '%, #6ae0d4 5px, transparent 6px)';
    }
    spinButtons.forEach((button, i) => {
      const selected = trim === i - 1;
      if (button.getAttribute('aria-pressed') === String(selected)) return;
      button.setAttribute('aria-pressed', String(selected));
      button.style.background = selected ? '#17665c' : 'rgba(12,26,40,.84)';
    });
    input.analog('touch', move, aim, trim);
  }
  function resetShot() {
    if (held) held.style.background = 'rgba(12,26,40,.84)';
    held = null;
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
  function position(e: PointerEvent) {
    if (e.pointerId === moving) {
      const rect = movePad.getBoundingClientRect();
      const x = (e.clientX - rect.left) * 2 / rect.width - 1;
      const y = 1 - (e.clientY - rect.top) * 2 / rect.height;
      const length = Math.max(1, Math.hypot(x, y));
      move = { x: x / length, y: y / length };
    } else if (!tap && e.pointerId === pressing) {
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
  panel.onpointercancel = panel.onlostpointercapture = abort;
  panel.onpointermove = position;
  panel.oncontextmenu = e => e.preventDefault();
  movePad.onpointerdown = e => {
    if (moving !== null || e.button !== 0) return;
    e.preventDefault();
    movePad.setPointerCapture(e.pointerId);
    moving = e.pointerId;
    position(e);
  };
  movePad.onpointerup = abort;
  const labels: Record<Shot, string> = {
    block: 'Block', push: 'Push', serve: 'Serve', loop: 'Loop', drive: 'Drive', smash: 'Smash',
  };
  for (const shot of Object.keys(labels) as Shot[]) {
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = labels[shot];
    button.style.cssText = surface + 'min-height:48px;padding:2px;border-radius:10px';
    button.onpointerdown = e => {
      if (pressing !== null || e.button !== 0) return;
      e.preventDefault();
      button.setPointerCapture(e.pointerId);
      pressing = e.pointerId;
      held = button;
      button.style.background = '#17665c';
      origin = { x: e.clientX, y: e.clientY };
      radius = Math.max(40, Math.min(68, button.clientWidth * 0.8));
      input.button('touch', shot, shot, true, e.timeStamp);
    };
    button.onpointerup = e => {
      if (pressing !== e.pointerId) return;
      position(e);
      input.button('touch', shot, shot, false, e.timeStamp);
      resetShot();
    };
    button.onclick = e => {
      // Keyboard and assistive technology activation has no pointer contact.
      if (e.detail || pressing !== null) return;
      input.button('touch', shot, shot, true, e.timeStamp);
      input.button('touch', shot, shot, false, e.timeStamp);
    };
    shots.append(button);
  }
  sync();
  return { cancel, dispose() { cancel(); panel.remove(); } };
}
