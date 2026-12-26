// Test driver for a standard controller. The production controls module
// still owns charge, shot profiles, deadzone, release and eligibility.
export function driver(seed, PlayerInput, commandFor) {
  const [shot, aim, reach, depth, trim] = [
    ['block', -.35, 1.4, -.65, -.2], ['block', .35, 1.35, -.45, 0],
    ['push', 0, 1.3, 0, .5], ['drive', .4, 1.55, .3, 0],
  ][Math.floor(seed / 2)]
  const player = new PlayerInput()
  let held, down, latched = false, previous = 0
  return function sample({tick, phase, server, ball, players}) {
    const ms = tick * 1000 / 240
    const { position: p, velocity: v } = ball
    const receiving = phase === 'rally' && v.z > 0
    const serving = phase === 'ready' && server === 0
    const move = receiving && p.z > -.9 ?
      Math.max(-1, Math.min(1, (p.x + v.x * .125 - players[0].position.x - .23) * 3)) : 0
    player.analog('gamepad', {x: move, y: 0}, {x: aim, y: depth}, trim, ms)
    if (!receiving) latched = false
    const due = receiving && !latched && p.z + v.z * .13 >= reach && p.z <= 1.9
    if (held && (held === 'serve' ? !serving : !receiving)) {
      player.cancel()
      held = undefined
    }
    if (!held && (due || serving)) {
      held = serving ? 'serve' : shot
      down = tick
      player.button('gamepad', held, held, true, ms)
    }
    if (held && (serving ? tick - down >= 18 :
      tick - down >= 5 && (p.z + v.z * .075 >= reach || tick - down >= 45))) {
      player.button('gamepad', held, held, false, ms)
      held = undefined
      latched = receiving
    }
    const c = commandFor(player.sample(ms), {phase, server})
    if (c.swing || c.serve) {
      if (tick - previous < 2) throw Error('repeated stroke edge')
      previous = tick
    }
    return c
  }
}
