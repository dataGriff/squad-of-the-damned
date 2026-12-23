/**
 * HUD (#45, framed for #58, moved into the safe area for #61): a bevelled bar
 * with squad portraits (gold frame for the active kid), hearts for the shared
 * HP, silver, lives, and the midnight clock or a prompt for the kid's ability.
 */
import type { Renderer } from '../engine/render';
import { SCREEN_W } from '../engine/constants';
import { KID_PORTRAITS, PORTRAIT_DIM_PAL } from './art/kids';
import { SILHOUETTE_PAL } from './art/common';
import { KIDS, KID_ORDER, type KidId, type Squad } from './squad';
import { SILVER, SILVER_PAL } from './art/items';
import { CLOCK, CLOCK_PAL, HEART_EMPTY, HEART_EMPTY_PAL, HEART_FULL, HEART_PAL, LIFE, LIFE_PAL } from './art/icons';
import { clock } from '../engine/clock';
import type { Colour } from './design/tokens';
import { SAFE } from './design/layout';
import { write } from './design/type';
import { panel } from './ui/panel';
import { prompt, type PromptContext } from './ui/prompt';


/** The HUD bar covers the top overscan band plus one row of content. */
export const HUD_H = SAFE.y + 18;
/** Top of the HUD's content row. */
const Y = SAFE.y;
const RIGHT = SAFE.x + SAFE.w;

/** A one-pixel bevel: light on the top-left, dark on the bottom-right. */
function bevel(r: Renderer, x: number, y: number, w: number, h: number, light: Colour, dark: Colour): void {
  r.rect(x, y, w, 1, light);
  r.rect(x, y, 1, h, light);
  r.rect(x, y + h - 1, w, 1, dark);
  r.rect(x + w - 1, y, 1, h, dark);
}

export interface HudLayout {
  hearts: number[];
  silverIcon: number;
  silverText: number;
  lifeIcon: number | null;
  lifeText: number | null;
  /** Where the left group ends: the right-hand clock or prompt must start after it. */
  end: number;
}

/**
 * Left-to-right positions for the hearts, silver and lives. Six hearts sit
 * 8px apart; the eight of assist's extra hearts (#78) pack to 7px so the row
 * still clears the ability prompt on the right.
 */
export function hudLayout(maxHp: number, showLives: boolean): HudLayout {
  const compact = maxHp > 6;
  const step = compact ? 7 : 8;
  const hearts = Array.from({ length: maxHp }, (_, i) => 88 + i * step);
  const silverIcon = hearts[maxHp - 1] + 7 + (compact ? 2 : 3);
  const silverText = silverIcon + 10;
  const lifeIcon = showLives ? silverText + (compact ? 19 : 20) : null;
  const lifeText = lifeIcon === null ? null : lifeIcon + 9;
  return { hearts, silverIcon, silverText, lifeIcon, lifeText, end: lifeText === null ? silverText + 16 : lifeText + 8 };
}

export interface HudState {
  squad: Squad;
  /** Lives left, or null when assist gives infinite lives (#78). */
  lives: number | null;
  /** Seconds into the finale, or null on a normal night. */
  timer: number | null;
  pagePopup: string | null;
  popupT: number;
  /** The popup's heading; a manual page unless it says otherwise (keepsakes, #74). */
  popupTitle?: string;
  prompts: PromptContext;
  /** Player two's kid in co-op (#77): their portrait is lit too, in their own colour. */
  p2?: KidId | null;
  /** A running clock for the timed post-game modes (#82), in seconds. */
  elapsed?: number | null;
}

/** Tiny numerals for the player badges on the portraits (#77). */
const BADGE: Record<1 | 2, string[]> = {
  1: ['.#.', '##.', '.#.', '.#.', '###'],
  2: ['##.', '..#', '.#.', '#..', '###'],
};
function badge(r: Renderer, n: 1 | 2, x: number, y: number, colour: Colour): void {
  r.rect(x - 1, y - 1, 5, 7, 'panel');
  BADGE[n].forEach((row, j) => [...row].forEach((c, i) => c === '#' && r.rect(x + i, y + j, 1, 1, colour)));
}

export function drawHud(r: Renderer, h: HudState): void {
  const { squad } = h;
  // bar
  r.rect(0, 0, SCREEN_W, HUD_H, 'panel');
  r.rect(0, HUD_H - 1, SCREEN_W, 1, 'edge');
  // portraits in bevelled frames
  KID_ORDER.forEach((id, i) => {
    const x = SAFE.x + i * 19;
    const active = squad.active === id;
    const two = h.p2 === id;
    const unlocked = squad.unlocked.includes(id);
    r.rect(x, Y, 18, 15, 'panel');
    if (active) bevel(r, x, Y, 18, 15, 'accent', 'accentShade');
    else if (two) bevel(r, x, Y, 18, 15, 'good', 'edge');
    else bevel(r, x, Y, 18, 15, 'shade', 'edge');
    const s = KID_PORTRAITS[id];
    r.ctx.save();
    r.ctx.beginPath();
    r.ctx.rect(x + 1, Y + 1, 16, 13);
    r.ctx.clip();
    r.sprite(s, !unlocked ? SILHOUETTE_PAL : active || two ? KIDS[id].palette : PORTRAIT_DIM_PAL, x + 9 - Math.floor(s.w / 2), Y + 2);
    r.ctx.restore();
    // in co-op, who's who (#77)
    if (h.p2 && active) badge(r, 1, x + 13, Y + 9, 'accent');
    if (two) badge(r, 2, x + 13, Y + 9, 'good');
  });
  // shared hearts, silver ammo and lives
  const row = Y + 4;
  const at = hudLayout(squad.maxHp, h.lives !== null);
  for (let i = 0; i < squad.maxHp; i++) {
    const full = i < squad.hp;
    r.sprite(full ? HEART_FULL : HEART_EMPTY, full ? HEART_PAL : HEART_EMPTY_PAL, at.hearts[i], row);
  }
  r.sprite(SILVER.frames[0], SILVER_PAL, at.silverIcon, row);
  write(r, 'display', `${squad.silver}`.padStart(2, '0'), at.silverText, row - 1);
  if (h.lives !== null && at.lifeIcon !== null && at.lifeText !== null) {
    r.sprite(LIFE, LIFE_PAL, at.lifeIcon, row);
    write(r, 'display', `${Math.max(0, h.lives)}`, at.lifeText, row - 1);
  }
  // the midnight clock, or the button for the active kid's ability
  if (h.timer !== null) {
    const m = Math.floor(h.timer / 60);
    const s = Math.floor(h.timer % 60);
    const text = `${11 - m}:${(59 - s).toString().padStart(2, '0')}`;
    // the clock pulses red as midnight closes in (#54)
    const late = h.timer > 60 ? 0 : h.timer > 30 ? 1 : 2;
    const pulse = late === 0 ? false : Math.floor((clock.now() * 1000) / (late === 1 ? 500 : 200)) % 2 === 0;
    const w = write(r, 'display', text, RIGHT, row - 1, { align: 'right', colour: late === 0 ? 'moon' : pulse ? 'danger' : late === 2 ? 'text' : 'moon' });
    r.sprite(CLOCK, CLOCK_PAL, RIGHT - w - 10, row);
  } else if (h.elapsed !== null && h.elapsed !== undefined) {
    const w = write(r, 'display', runClock(h.elapsed), RIGHT, row - 1, { align: 'right', colour: 'moon' });
    r.sprite(CLOCK, CLOCK_PAL, RIGHT - w - 10, row);
  } else prompt(r, h.prompts, 'action', ABILITY_HINT[squad.active], RIGHT, row, { align: 'right' });
  if (h.pagePopup && h.popupT > 0) {
    const inner = panel(r, { x: 20, y: 192, w: SCREEN_W - 40, h: 32 }, 'paper');
    write(r, 'paperHeading', h.popupTitle ?? 'MANUAL PAGE FOUND!', SCREEN_W / 2, inner.y - 1, { align: 'center' });
    write(r, 'paperNote', h.pagePopup, SCREEN_W / 2, inner.y + 11, { align: 'center' });
  }
}

const ABILITY_HINT: Record<string, string> = { sling: 'SHOOT', garlic: 'BOMB', big: 'PUNCH', little: 'JUMP' };

/** A running time as m:ss.t (#82). */
export function runClock(t: number): string {
  const tenths = Math.floor(t * 10);
  const m = Math.floor(tenths / 600);
  const s = Math.floor((tenths % 600) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${tenths % 10}`;
}
