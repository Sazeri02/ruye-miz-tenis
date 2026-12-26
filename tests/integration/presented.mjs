// Playwright serializes this function into the live page. Keep it self-contained.
export function presented({ last, width, height }) {
  const c = document.querySelector('canvas[data-tick]')
  if (!c || c.clientWidth !== width || c.clientHeight !== height || !c.width || !c.height) return false
  // Allow independent integer flooring of both physical dimensions. A CSS
  // resize alone is insufficient when the GPU is still using the old buffer.
  if (Math.abs(c.width * height - c.height * width) > Math.max(width, height)) return false
  const tick = Number(c.dataset.tick)
  const submitted = Number(c.dataset.presented)
  return submitted > last + 8 && submitted <= tick
}
