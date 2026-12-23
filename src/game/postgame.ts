/**
 * After midnight (#82): the modes that open once the portal is closed, and
 * the extras that open once every manual page is found. The rules are here,
 * pure; the scenes are in scenes/postgame.ts.
 */
import type { SaveData } from '../engine/save';
import { pagesFound } from './manual';
import { NIGHTS } from './levels/nights';

export type PostMode = 'rush' | 'timeAttack' | 'midnight';

/** How a post-game run ended. */
export interface RunEnd {
  mode: PostMode;
  night: string | null;
  won: boolean;
  /** A new best time. */
  record: boolean;
  time: number;
}

/**
 * Midnight mode: the same nights, harder, from the existing tuning values.
 * One heart per kid in the shared pool, no lamps to fall back to, enemies on a
 * faster clock, and every boss starts in its final phase.
 */
export const MIDNIGHT = {
  heartsPerKid: 1,
  lamps: false,
  enemyPace: 1.35,
  bossesStartFinal: true,
} as const;

/** The modes open once the game has been finished. */
export function postGameUnlocked(save: SaveData): boolean {
  return save.gameComplete;
}
/** The extras open once every manual page is found. */
export function extrasUnlocked(save: SaveData): boolean {
  const { found, total } = pagesFound(save.pages);
  return found >= total;
}


/** The boss rush runs through every night's boss in order. */
export const RUSH_ORDER = NIGHTS.map((n) => n.boss);
