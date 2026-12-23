/**
 * Signature enemies (#73): one per night, each inviting a particular kid.
 * Same conventions as monsters.ts: 1 = outline/shade, 2 = body, 3 = accent;
 * sprites face left and the renderer flips them to face right.
 */
import { anim, type AnimDef, type Sprite } from '../../engine/sprites';
import { PixelArt } from '../../engine/pixelart';
import { pal } from '../palette';
import { flipV, laidDown, rim, squat } from './monsters';

/** One sprite per name: poses are drawn by functions called more than once. */
const made = new Map<string, Sprite>();
const sp = (p: PixelArt, name: string): Sprite => {
  if (!made.has(name)) made.set(name, p.toSprite(name));
  return made.get(name)!;
};

/* ---------- Mansion: the suit of armour ---------- */

/** Dark steel, polished plates, and a red plume (and eyes, once it wakes). */
export const ARMOUR_PAL = pal('darkGrey', 'lightGrey', 'brightRed');
function armour(pose: 'still' | 'wake' | 'stepA' | 'stepB'): Sprite {
  const p = new PixelArt(16, 32);
  // plume
  p.rect(7, 0, 3, 2, 3).set(10, 1, 3).set(10, 2, 3).set(11, 2, 3);
  // helmet with a visor slit (the eyes show in the slit once it's awake)
  p.ellipse(8, 6, 3.5, 3.5, 2);
  p.hline(5, 6, 7, 1);
  if (pose !== 'still') p.set(6, 6, 3).set(8, 6, 3);
  p.vline(10, 4, 4, 1);
  // pauldrons and breastplate
  p.rect(3, 10, 11, 3, 2).hline(3, 12, 11, 1).set(3, 10, 1).set(13, 10, 1);
  p.rect(5, 13, 7, 7, 2).vline(8, 14, 5, 1).hline(5, 19, 7, 1);
  // arms and gauntlets; the halberd in the front hand
  const arm = pose === 'stepA' ? 1 : pose === 'stepB' ? -1 : 0;
  p.rect(3, 13 + arm, 2, 6, 2).rect(12, 13 - arm, 2, 6, 2);
  p.hline(3, 19 + arm, 2, 1).hline(12, 19 - arm, 2, 1);
  p.vline(1, 4 + arm, 27, 1);
  p.rect(0, 5 + arm, 1, 4, 2).set(2, 6 + arm, 2).set(1, 3 + arm, 2);
  // tassets and legs
  p.rect(5, 20, 7, 3, 2).hline(5, 22, 7, 1);
  const [lx, rx] = pose === 'stepA' ? [3, 10] : pose === 'stepB' ? [6, 8] : [5, 9];
  p.rect(lx, 23, 3, 8, 2).rect(rx, 23, 3, 8, 2);
  p.set(lx + 1, 26, 1).set(rx + 1, 26, 1);
  p.hline(lx - 1, 31, 4, 1).hline(rx, 31, 4, 1);
  return sp(p, `armour_${pose}`);
}
export const ARMOUR: Record<string, AnimDef> = {
  still: anim([armour('still')], 1),
  wake: anim([armour('wake'), squat(armour('wake'), 20, 1, 'armour_rattle')], 14),
  march: anim([armour('stepA'), armour('wake'), armour('stepB'), armour('wake')], 5),
};
export const ARMOUR_DOWN = laidDown(armour('wake'), 'armour_down');

/* ---------- Graveyard: the ghost ---------- */

export const GHOST_PAL = pal('black', 'white', 'lavender');
function ghost(frame: number): Sprite {
  const p = new PixelArt(16, 16);
  p.ellipse(8, 6, 5, 5, 2);
  p.rect(3, 6, 11, 6, 2);
  // the hem ripples
  for (let x = 3; x < 14; x++) {
    const long = (x + frame) % 4 < 2;
    p.vline(x, 12, long ? 3 : 1, 2);
  }
  for (let y = 2; y < 15; y++) for (let x = 9; x < 16; x++) if (p.get(x, y) === 2 && !p.get(x + 1, y)) p.set(x, y, 3);
  // hollow eyes, and a mouth that opens to moan
  p.rect(4, 5, 2, 3, 1).rect(8, 5, 2, 3, 1);
  if (frame === 2) p.rect(6, 9, 2, 2, 1);
  else p.hline(6, 10, 2, 1);
  return sp(p, `ghost_${frame}`);
}
export const GHOST: Record<string, AnimDef> = {
  drift: anim([ghost(0), ghost(1)], 3),
  moan: anim([ghost(2)], 1),
};
/** What you see of a ghost close up between flashes: just its eyes. */
export const GHOST_EYES = (() => {
  const p = new PixelArt(16, 16);
  p.rect(4, 6, 2, 1, 3).rect(8, 6, 2, 1, 3);
  return sp(p, 'ghost_eyes');
})();
export const GHOST_FADE = ghost(2);

/* ---------- Suburb: the crow ---------- */

export const CROW_PAL = pal('black', 'mist', 'yellow');
function crow(pose: 'perch' | 'flap' | 'dive'): Sprite {
  const p = new PixelArt(16, 12);
  if (pose === 'dive') {
    // stretched out, beak first, wings swept back
    p.ellipse(8, 6, 5, 2, 2);
    p.circle(3, 5, 2, 2);
    p.tri(0, 6, 2, 5, 2, 7, 3);
    p.tri(7, 5, 15, 1, 12, 6, 1);
    p.tri(10, 7, 15, 9, 12, 6, 1);
    rim(p, 2, 1);
    p.set(3, 4, 3);
    return sp(p, 'crow_dive');
  }
  p.ellipse(9, 7, 4, 3, 2); // body
  p.circle(5, 4, 2, 2); // head
  p.tri(1, 4, 3, 3, 3, 5, 3); // beak
  p.tri(12, 7, 15, 9, 12, 9, 2); // tail
  if (pose === 'flap') {
    p.tri(8, 6, 10, 0, 14, 2, 1);
    p.tri(8, 6, 6, 0, 3, 1, 1);
  } else p.ellipse(10, 7, 3, 2, 1); // folded wing
  rim(p, 2, 1);
  p.set(5, 3, 3); // eye
  p.set(8, 10, 3).set(10, 10, 3).set(8, 11, 3).set(10, 11, 3); // feet
  return sp(p, `crow_${pose}`);
}
export const CROW: Record<string, AnimDef> = {
  perch: anim([crow('perch')], 1),
  flap: anim([crow('flap'), crow('perch')], 12),
  dive: anim([crow('dive')], 1),
  fly: anim([crow('flap'), crow('perch')], 8),
};
export const CROW_DEAD = flipV(crow('perch'), 'crow_dead');

/* ---------- Sewer: the mummified rat ---------- */

export const MUMRAT_PAL = pal('darkBrown', 'tan', 'white');
function mumrat(frame: number): Sprite {
  const p = new PixelArt(18, 9);
  p.ellipse(9, 5, 6, 3, 2);
  p.ellipse(4, 5, 3, 2.2, 2);
  p.tri(0, 6, 3, 4, 3, 7, 2);
  p.set(3, 2, 2).set(4, 2, 2);
  rim(p, 2, 1);
  // bandage wraps
  for (let x = 5; x < 15; x += 3) for (let y = 2; y < 9; y++) if (p.get(x + (y >> 1), y) === 2) p.set(x + (y >> 1), y, 1);
  p.set(3, 4, 3); // the eye glows
  // trailing bandage instead of a tail
  for (let x = 14; x < 18; x++) p.set(x, 6 - ((x + frame) % 2), 2);
  const legs = frame === 0 ? [5, 7, 11, 13] : [4, 8, 10, 14];
  for (const lx of legs) p.set(lx, 8, 1);
  return sp(p, `mumrat_${frame}`);
}
/** Knocked apart: a heap of bandages with an eye still glowing in it. */
function heap(stir: number): Sprite {
  const p = new PixelArt(18, 9);
  p.ellipse(9, 7, 7, 2, 2);
  p.ellipse(6 + stir, 5, 3, 1.5, 2);
  rim(p, 2, 1);
  for (let x = 3; x < 16; x += 3) p.set(x, 7, 1);
  p.set(6 + stir, 5, 3);
  return sp(p, `mumrat_heap_${stir}`);
}
export const MUMRAT: Record<string, AnimDef> = {
  run: anim([mumrat(0), mumrat(1)], 10),
  heap: anim([heap(0)], 1),
  stir: anim([heap(0), heap(1)], 12),
};
export const MUMRAT_DUST = heap(1);

/* ---------- Storm drain: the eel ---------- */

export const EEL_PAL = pal('black', 'olive', 'yellow');
function eel(bite: boolean): Sprite {
  const p = new PixelArt(12, 32);
  // body: a thick ribbon that sways down into the water
  for (let y = 6; y < 32; y++) {
    const x = 4 + Math.round(Math.sin(y / 4) * 2);
    p.hline(x, y, 4, 2);
  }
  // head, facing left, jaw open to bite
  p.ellipse(6, 4, 4, 3, 2);
  p.tri(0, 4, 3, 2, 3, 6, 2);
  if (bite) {
    p.tri(0, 3, 4, 4, 0, 6, 0);
    p.set(1, 4, 3).set(2, 4, 3);
  }
  rim(p, 2, 1);
  p.set(5, 2, 3).set(6, 2, 3); // eye
  for (let y = 9; y < 32; y += 3) p.set(5 + Math.round(Math.sin(y / 4) * 2), y, 3); // fin spines
  return sp(p, bite ? 'eel_bite' : 'eel_rise');
}
const EEL_FULL = eel(false);
const EEL_BITE = eel(true);
/** The eel `n` pixels out of the water: the top n rows of the full sprite. */
function emerge(src: Sprite, n: number): Sprite {
  const s = PixelArt.from(src);
  const p = new PixelArt(src.w, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < src.w; x++) p.set(x, y, s.get(x, y));
  return sp(p, `${src.name}_${n}`);
}
/** Rising frames, every four pixels out of the water, and the bite at full height. */
export const EEL_RISE: Sprite[] = [4, 8, 12, 16, 20, 24, 28, 32].map((n) => emerge(EEL_FULL, n));
export const EEL_STRIKE: Sprite = EEL_BITE;
/** Lurking: two eyes just above the surface. */
export const EEL_EYES = (() => {
  const p = new PixelArt(12, 3);
  p.hline(4, 1, 4, 1).set(5, 0, 3).set(6, 0, 3);
  return sp(p, 'eel_eyes');
})();
export const EEL_DEAD = flipV(EEL_RISE[3], 'eel_dead');

/* ---------- Hotel: the invisible guest (#80) ---------- */

/** Only drawn floured: a dressing gown and slippers in flour. */
export const GUEST_PAL = pal('darkGrey', 'lightGrey', 'white');
function guest(frame: number): Sprite {
  const p = new PixelArt(14, 22);
  const s = frame ? 1 : -1;
  p.ellipse(7, 4, 3.5, 3.5, 2); // head
  p.rect(3, 8, 8, 10, 2).tri(1, 18, 3, 8, 3, 18, 2).tri(11, 8, 13, 18, 11, 18, 2); // gown
  p.rect(4 + s, 18, 2, 3, 2).rect(8 - s, 18, 2, 3, 2); // legs
  p.rect(3 + s, 21, 4, 1, 2).rect(7 - s, 21, 4, 1, 2); // slippers
  p.limb(4, 9, 1, 14, 1, 2); // the arm that holds the cup
  rim(p, 2, 1);
  p.hline(3, 13, 8, 3).vline(7, 9, 4, 1); // belt and the gown's fold
  p.set(5, 4, 1).set(8, 4, 1); // two flour-dark eye hollows
  return sp(p, `guest_${frame}`);
}
export const GUEST = { walk: anim([guest(0), guest(1)], 5) };
export const GUEST_GONE = (() => {
  // flour settling in a heap where it stood
  const p = new PixelArt(14, 22);
  p.ellipse(7, 20, 6, 2, 2).set(3, 17, 3).set(10, 16, 3).set(7, 14, 3);
  rim(p, 2, 1);
  return sp(p, 'guest_gone');
})();

/** Single frames for the registry, the manual and the style guide. */
export const SIGNATURE_ART = {
  armour: { sprite: ARMOUR.march.frames[1], pal: ARMOUR_PAL },
  ghost: { sprite: GHOST.moan.frames[0], pal: GHOST_PAL },
  crow: { sprite: CROW.perch.frames[0], pal: CROW_PAL },
  mumrat: { sprite: MUMRAT.run.frames[0], pal: MUMRAT_PAL },
  eel: { sprite: EEL_STRIKE, pal: EEL_PAL },
  guest: { sprite: GUEST.walk.frames[0], pal: GUEST_PAL },
};
