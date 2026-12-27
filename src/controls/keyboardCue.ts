import type { InputTiming, PlayerInput, Shot } from './input';
import styles from './keyboardCue.css?inline';

function releaseLabel(code: string) {
  const key = /^(?:Key[A-Z]|Digit[0-9])$/.test(code) ? code.at(-1) : code === 'Space' ? code : '';
  return key ? 'Release ' + key : 'Release';
}

/** Show the manual backswing, never a contact prediction. No independent clock loop. */
export function mountKeyboardCue(root: HTMLElement, input: PlayerInput) {
  const doc = root.ownerDocument;
  const clock = doc.defaultView!.performance;
  const style = doc.createElement('style');
  style.textContent = styles;
  const panel = doc.createElement('div');
  panel.className = 'tt-key-shot';
  panel.hidden = true;
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Keyboard stroke');
  const name = doc.createElement('strong');
  const prompt = doc.createElement('span');
  const meter = doc.createElement('div');
  meter.setAttribute('role', 'progressbar');
  meter.setAttribute('aria-label', 'Backswing');
  panel.append(name, ' ', prompt, meter);
  root.append(style, panel);

  let late: Shot | null = null;
  let until = 0;
  let percent = -1;

  function onDecision(result: Readonly<InputTiming>) {
    // The scoreboard already handles an expired toss. This is a local
    // indication of an expired return, independent of paddle contact.
    late = result.source === 'keyboard' && result.shot !== 'serve' && result.outcome === 'expired'
      ? result.shot : null;
    if (late) until = clock.now() + 650;
  }
  function update() {
    const now = clock.now();
    const hold = input.keyboardHold(now);
    if (hold || now >= until) late = null;
    const shot = hold?.shot ?? late;
    if (!shot) {
      if (!panel.hidden) panel.hidden = true;
      return;
    }
    const instruction = hold ? releaseLabel(hold.code) : 'Input expired';
    if (name.textContent !== shot) name.textContent = shot;
    if (prompt.textContent !== instruction) prompt.textContent = instruction;
    if (meter.hidden !== !!late) meter.hidden = !!late;
    if (hold) {
      const value = Math.floor(hold.progress * 100);
      if (value !== percent) {
        percent = value;
        meter.setAttribute('aria-valuenow', String(value));
        meter.style.transform = 'scaleX(' + value / 100 + ')';
      }
    }
    if (panel.hidden) panel.hidden = false;
  }
  return {
    onDecision,
    frame(rally: boolean) {
      if (!rally) late = null;
      if (late || !panel.hidden) update();
    },
    setTouch(active: boolean) {
      panel.classList.toggle('tt-key-hybrid', active);
    },
    onStrokeChange() {
      late = null;
      update();
    },
    dispose() {
      panel.remove();
      style.remove();
    },
  };
}
