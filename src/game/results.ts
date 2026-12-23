/**
 * Night results and ranks (#75). A rank is earned with points, two each for
 * time, deaths and cards and one for the night's manual pages:
 *
 * | | 2 points | 1 point |
 * |---|---|---|
 * | time | under par | under 1.5 × par |
 * | deaths | none | two or fewer |
 * | cards | all three | at least one |
 * | pages | | all of the night's pages |
 *
 * 7 points is S, 5 or more A, 3 or more B, 1 or more C, otherwise D. Par is
 * set by the night's length, about a tile every 0.8 s.
 */
import { RANKS } from '../engine/save';

export interface RunResult {
  /** Seconds in play, not counting the intro, pauses or the results. */
  time: number;
  deaths: number;
  pages: { found: number; total: number };
  cards: { found: number; total: number };
  silver: number;
  /** Assist options were on: the rank stands, but it's marked. */
  assist: boolean;
}

/** Par for a night `widthTiles` long, in whole seconds. */
export function parTime(widthTiles: number): number {
  return Math.round(widthTiles * 0.8);
}

export function rankPoints(r: RunResult, par: number): number {
  let p = 0;
  p += r.time < par ? 2 : r.time < par * 1.5 ? 1 : 0;
  p += r.deaths === 0 ? 2 : r.deaths <= 2 ? 1 : 0;
  p += r.cards.found >= r.cards.total ? 2 : r.cards.found > 0 ? 1 : 0;
  p += r.pages.found >= r.pages.total ? 1 : 0;
  return p;
}

export function rankFor(r: RunResult, par: number): string {
  const p = rankPoints(r, par);
  return p >= 7 ? RANKS[0] : p >= 5 ? RANKS[1] : p >= 3 ? RANKS[2] : p >= 1 ? RANKS[3] : RANKS[4];
}

/** 75 → "1:15"; an hour or more → "1:02:03". */
export function clockTime(seconds: number): string {
  const s = Math.floor(seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}
