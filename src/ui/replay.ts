import type { createHighlights } from '../broadcast'
import { HZ } from '../contracts'
import { element, label } from './board'
import type { Pair } from './score'
import css from './replay.css?inline'

export type Review = Pick<ReturnType<typeof createHighlights>,
  'prepare' | 'start' | 'stop' | 'seek' | 'step' | 'toggle'>
type Clip = NonNullable<ReturnType<Review['prepare']>>
type Button = (text: string, action: () => void, className?: string) => HTMLButtonElement

/** The existing modal owns focus, pause and input isolation. No second clock. */
export function replayControls(review: Review, clip: Clip, names: Pair<string>, button: Button, back: () => void) {
  const content = element('div', 'tt-review')
  const header = element('div', 'tt-review-header')
  const bug = element('div', 'tt-review-bug')
  const speed = element('span')
  const offset = element('span')
  offset.title = 'Simulation time from the last paddle contact tick'
  bug.append(element('strong', '', 'Replay'), speed, offset)
  const result = element('div', 'tt-review-result')
  const award = { point: 'Point', game: 'Game', match: 'Match' }[clip.outcome]
  const score = element('strong', '', clip.score.join('–'))
  score.title = clip.outcome === 'point' ? 'Points' : 'Games'
  result.title = award + ' · ' + names[clip.winner] + ' · ' + score.title + ' ' + score.textContent
  result.append(award + ' · ', element('bdi', '', names[clip.winner]), score)
  header.append(bug, result)

  const rail = element('div', 'tt-review-rail')
  const marks = element('div', 'tt-review-marks')
  const timeline = element('input')
  timeline.type = 'range'
  timeline.min = '0'
  timeline.max = '10000'
  timeline.value = '0'
  timeline.setAttribute('aria-label', 'Replay position')
  timeline.oninput = () => review.seek(clip.at(timeline.valueAsNumber / 10000 * clip.duration).sourceTime * HZ)
  const mark = (tick: number, name: string) => {
    const pin = element('span')
    pin.title = name
    pin.style.left = 100 * clip.timeAt(tick / HZ) / clip.duration + '%'
    marks.append(pin)
  }
  mark(clip.impactTick, 'Last paddle contact')
  const bounce = clip.bounceTick
  if (bounce !== undefined) mark(bounce, 'Table bounce')
  rail.append(marks, timeline)
  content.append(element('style', '', css), header, rail)

  const play = button('Pause', review.toggle, 'tt-primary')
  const contact = button('Contact', () => review.seek(clip.impactTick))
  contact.title = 'Last paddle contact · ' + names[clip.striker]
  const step = (direction: 1 | -1) => {
    const control = button(direction === 1 ? '+' : '−', () => review.step(direction), 'tt-review-step')
    control.title = (direction === 1 ? 'Next' : 'Previous') + ' tick'
    control.setAttribute('aria-label', control.title)
    control.setAttribute('aria-keyshortcuts', direction === 1 ? 'ArrowRight' : 'ArrowLeft')
    return control
  }
  const buttons = [play, step(-1), contact, step(1)]
  if (bounce !== undefined) buttons.push(button('Bounce', () => review.seek(bounce)))
  buttons.push(button('Back', back))

  review.start(({ tick, offsetMs, rate, done, progress }) => {
    const relative = (offsetMs > 0 ? '+' : '') + offsetMs + ' ms'
    label(speed, rate ? Number(rate.toFixed(3)) + '×' : done ? 'End' : 'Still')
    label(offset, relative)
    timeline.dataset.tick = String(tick)
    label(play, rate ? 'Pause' : done ? 'Again' : 'Play')
    timeline.valueAsNumber = Math.round(progress * 10000)
    timeline.setAttribute('aria-valuetext', relative + ' from contact')
  }, () => {
    // Read the actual controls once on entry and after a viewport change.
    // The lower margin also leaves room for the grip beneath the blade.
    const height = Math.max(1, content.closest('dialog')!.clientHeight)
    return {
      left: 0.05, right: 0.05,
      top: Math.min(0.4, Math.max(0.08, (header.getBoundingClientRect().bottom + 8) / height)),
      bottom: Math.min(0.4, Math.max(0.10, 1 - (rail.getBoundingClientRect().top - 18) / height)),
    }
  })
  return { content, buttons }
}
