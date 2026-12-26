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
  panel.append(movePad, shots);
  host.append(panel);
  const neutral = () => ({ x: 0, y: 0 });
  let move = neutral(), aim = neutral();
  let moving: number | null = null;
  let pressing: number | null = null;
  let held: HTMLElement | null = null;
  let origin: Stick = neutral();
  let radius = 1;

  function sync() {
    marker.style.transform = 'translate(' + move.x * 110 + '%, ' + -move.y * 110 + '%)';
    input.analog('touch', move, aim);
  }
  function resetShot() {
    if (held) held.style.background = 'rgba(12,26,40,.84)';
    held = null;
    pressing = null;
    aim = neutral();
    sync();
  }
  function cancel() {
    input.cancel('touch');
    moving = null;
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
    } else if (e.pointerId === pressing) {
      aim = { x: (e.clientX - origin.x) / radius, y: (origin.y - e.clientY) / radius };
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
  return { cancel, dispose() { cancel(); panel.remove(); } };
}
