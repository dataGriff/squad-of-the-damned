/**
 * Adaptive music (#81): how hard the music should push, from what's happening.
 * Pure, so the rules are tested; the night scene feeds it every frame and hands
 * the answer to the sequencer, which changes on the next beat.
 */

/** Within this many pixels of an unstarted arena, a night's song picks up its drums. */
export const NEAR_ARENA = 2 * 256;
/** The finale speeds up for its last this-many seconds. */
export const FINALE_RUSH = 30;

export interface MusicState {
  /** The boss's phase (0, 1, 2) while a fight is on. */
  bossPhase?: number | null;
  /** Seconds left on the finale clock, if there is one. */
  timer?: number | null;
  /** Horizontal distance to the next arena that hasn't started, in pixels. */
  toArena?: number | null;
  hp: number;
  maxHp: number;
}

export function musicIntensity(s: MusicState): number {
  if (s.bossPhase !== null && s.bossPhase !== undefined) return s.bossPhase;
  if (s.timer !== null && s.timer !== undefined) return s.timer <= FINALE_RUSH ? 1 : 0;
  const near = s.toArena !== null && s.toArena !== undefined && s.toArena <= NEAR_ARENA;
  const low = s.hp <= Math.ceil(s.maxHp / 3);
  return near || low ? 1 : 0;
}
