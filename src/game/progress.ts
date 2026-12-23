/**
 * How far a save has got (#75), for the title screen's slots: nights cleared,
 * the finale, manual pages, cards and keepsakes, as one percentage.
 */
import type { SaveData } from '../engine/save';
import { MANUAL_PAGES } from './manual';
import { CARDS } from './cards';
import { KEEPSAKES } from './upgrades';
import { NIGHTS } from './levels/nights';
import { clockTime } from './results';

export function completion(d: SaveData): number {
  const got = d.nightsCleared.length + (d.gameComplete ? 1 : 0) + d.pages.filter((p) => MANUAL_PAGES.some((m) => m.id === p)).length + d.cards.filter((c) => c in CARDS).length + d.keepsakes.filter((k) => k in KEEPSAKES).length;
  const total = NIGHTS.length + 1 + MANUAL_PAGES.length + Object.keys(CARDS).length + Object.keys(KEEPSAKES).length;
  return Math.floor((100 * got) / total);
}

/** A slot's one-line summary: nights cleared, completion and playtime, or EMPTY. */
export function slotLine(d: SaveData | null): string {
  if (!d) return 'EMPTY';
  return `${d.nightsCleared.length}/${NIGHTS.length} ${String(completion(d)).padStart(3)}% ${clockTime(d.playtime).padStart(7)}`;
}
