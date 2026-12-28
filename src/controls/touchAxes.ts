import type { Stick } from './input';

type Pad = Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;
type Point = Pick<PointerEvent, 'clientX' | 'clientY'>;
const clamp = (axis: number) => Math.max(-1, Math.min(1, axis));

function offset(e: Point, rect: Pad): Stick {
  return {
    x: (e.clientX - rect.left) * 2 / rect.width - 1,
    y: 1 - (e.clientY - rect.top) * 2 / rect.height,
  };
}

export function placement(e: Point, rect: Pad): Stick {
  // A finger can continue past the edge of the captured rectangular pad.
  const { x, y } = offset(e, rect);
  return { x: clamp(x), y: clamp(y) };
}

export function movement(e: Point, rect: Pad): Stick {
  const { x, y } = offset(e, rect);
  // Keep the centre, dead zone and fine footwork unchanged. Map the
  // outer half to full travel at the tick marks, clear of the screen edge.
  const radius = Math.hypot(x, y);
  if (radius <= 0.5) return { x, y };
  const travel = Math.min(1, 0.5 + 0.5 * (radius - 0.5) / (0.8 - 0.5));
  return { x: x / radius * travel, y: y / radius * travel };
}

export function shotAxis(delta: number, start: number, size: number, radius: number) {
  const room = delta < 0 ? start : size - start;
  // Normally leave a 6px gutter and at least 12px of travel. Near a
  // screen edge let a drag end 2px inside it, with a 6px precision floor.
  const minimum = Math.max(6, Math.min(12, room - 2));
  return clamp(delta / Math.max(minimum, Math.min(radius, room - 6)));
}
