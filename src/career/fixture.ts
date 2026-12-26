import type { nextMatch } from './progression'

export type Fixture = NonNullable<ReturnType<typeof nextMatch>>
export type OpponentSkill = 'club' | 'advanced' | 'elite'

/** The host can pass this directly into the shared HUD options. */
export interface CareerMatch extends Fixture {
  readonly names: readonly [string, string]
  readonly eventTitle: string
  readonly engineSeed: number
  readonly skill: OpponentSkill
}

export interface MatchActions {
  restart(engineSeed?: number, skill?: OpponentSkill): void
  setPaused(paused: boolean): void
}

/** Same stable fixture seed as tournament/native.ts. The career branch must
 * still build independently when tournament sources are absent. */
export function describeFixture(fixture: Fixture, matchId = fixture.id): CareerMatch {
  let engineSeed = 0
  for (const char of matchId) engineSeed = (Math.imul(31, engineSeed) + char.charCodeAt(0)) >>> 0
  return {
    ...fixture,
    names: [fixture.player.name, fixture.opponent],
    eventTitle: fixture.event.name + ' · ' + fixture.round,
    engineSeed,
    skill: fixture.difficulty < 55 ? 'club' : fixture.difficulty < 73 ? 'advanced' : 'elite'
  }
}
