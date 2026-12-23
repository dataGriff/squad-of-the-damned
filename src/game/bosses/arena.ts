/**
 * Arena pieces for the bosses' third phases (#76): the Count's candles, the
 * Giant's gravestones, the Gill creature's winch and geysers, and the
 * darkness the Count fights in.
 */
import type { Renderer } from '../../engine/render';
import { anim, defineSprite, type Sprite } from '../../engine/sprites';
import { applyGravity, makeBody, overlaps, stepBody, type Body } from '../../engine/physics';
import { audio } from '../../engine/audio';
import { SCREEN_H, SCREEN_W } from '../../engine/constants';
import { rand } from '../../engine/random';
import { pal } from '../palette';
import { PixelArt } from '../../engine/pixelart';
import { measure, write } from '../design/type';
import { SAFE } from '../design/layout';
import { Crate } from '../objects';
import type { Entity, World } from '../world';

const S = defineSprite;

/* ---------- art ---------- */

export const CANDLE_PAL = pal('darkBrown', 'cream', 'orange');
/** A brass candlestick, 8×14: unlit, and two flickers of flame. */
export const CANDLE = S('candle', ['........', '........', '........', '........', '...11...', '..1221..', '..1221..', '..1221..', '..1221..', '.133331.', '...33...', '...33...', '..3333..', '.111111.']);
export const CANDLE_LIT = anim(
  [
    S('candle_lit_0', ['...3....', '..333...', '..323...', '...3....', '...11...', '..1221..', '..1221..', '..1221..', '..1221..', '.133331.', '...33...', '...33...', '..3333..', '.111111.']),
    S('candle_lit_1', ['....3...', '...333..', '..3323..', '...3....', '...11...', '..1221..', '..1221..', '..1221..', '..1221..', '.133331.', '...33...', '...33...', '..3333..', '.111111.']),
  ],
  6,
);

export const GRAVE_PAL = pal('black', 'grey', 'lightGrey');
/** A torn-up gravestone, 16×16: the Giant's missile and, once landed, cover. */
export const GRAVESTONE = S('gravestone', [
  '................',
  '.....111111.....',
  '....12222221....',
  '...1223333221...',
  '...1222222221...',
  '...1223223221...',
  '...1222332221...',
  '...1223223221...',
  '...1222222221...',
  '...1223333221...',
  '...1222222221...',
  '...1222222221...',
  '..112222222211..',
  '..122222222221..',
  '.11111111111111.',
  '.1............1.',
]);

export const WINCH_PAL = pal('darkBrown', 'rust', 'yellow');
/** The sluice winch, 16×16, in two turns: a spoked wheel on a post. */
function winch(turn: number): Sprite {
  const p = new PixelArt(16, 16);
  p.rect(7, 10, 2, 5, 1).hline(4, 15, 8, 1); // post and base
  p.circle(8, 6, 5.5, 1);
  p.circle(8, 6, 4.5, 2);
  p.circle(8, 6, 3.5, 0);
  const spokes = turn ? [[0, -1], [1, 0], [0, 1], [-1, 0]] : [[1, -1], [1, 1], [-1, 1], [-1, -1]];
  for (const [dx, dy] of spokes) p.line(8, 6, 8 + dx * 4, 6 + dy * 4, 2);
  p.rect(7, 5, 2, 2, 3); // hub
  p.set(5 + turn * 6, 2, 3); // a handle
  return p.toSprite(`winch_${turn}`);
}
export const WINCH = anim([winch(0), winch(1)], 8);

/* ---------- the Count's candles ---------- */

export class Candle implements Entity {
  static LIGHT = 44;
  kind = 'candle';
  dead = false;
  hostile = true; // targetable by shots
  layer = 5;
  w = 8;
  h = 14;
  lit = true;
  private t = rand() * 2;
  constructor(public x: number, public y: number) {}
  get lightX() {
    return this.x + 4;
  }
  get lightY() {
    return this.y + 2;
  }
  /** Casey relights a cold candle with a shot; a lit one lets shots pass. */
  hit(world: World, kind: string): boolean {
    if (this.lit || (kind !== 'pebble' && kind !== 'silver')) return false;
    this.lit = true;
    audio.play('lob');
    for (let i = 0; i < 4; i++) world.particles.sparkle(this.lightX + (rand() - 0.5) * 6, this.lightY, 'yellow');
    return true;
  }
  snuff(world: World): void {
    if (!this.lit) return;
    this.lit = false;
    world.particles.emit({ x: this.lightX, y: this.lightY, vx: 0, vy: -20, life: 0.8, colour: 'grey', size: 1, gravity: -10, kind: 'drop' });
  }
  lights(x: number, y: number, extra = 0): boolean {
    return this.lit && Math.hypot(x - this.lightX, y - this.lightY) < Candle.LIGHT + extra;
  }
  update(_world: World, dt: number): void {
    this.t += dt;
  }
  draw(r: Renderer, cx: number, cy: number): void {
    const s = this.lit ? CANDLE_LIT.frames[Math.floor(this.t * 6) % 2] : CANDLE;
    r.sprite(s, CANDLE_PAL, this.x - cx, this.y - cy);
  }
}

/**
 * Darkness with holes (#76): solid black, a dithered rim, and clear circles
 * around each light. `holes` are in world pixels.
 */
export function drawDarkness(r: Renderer, holes: { x: number; y: number; r: number }[], cx: number, cy: number, top = 0): void {
  const RIM = 8;
  const level = new Uint8Array(SCREEN_W);
  for (let sy = top; sy < SCREEN_H; sy++) {
    level.fill(0);
    const wy = sy + cy;
    for (const h of holes) {
      const dy = wy - h.y;
      const outer = h.r + RIM;
      if (Math.abs(dy) >= outer) continue;
      const ho = Math.sqrt(outer * outer - dy * dy);
      const hi = Math.abs(dy) < h.r ? Math.sqrt(h.r * h.r - dy * dy) : -1;
      const x0 = Math.max(0, Math.round(h.x - cx - ho));
      const x1 = Math.min(SCREEN_W, Math.round(h.x - cx + ho));
      for (let x = x0; x < x1; x++) {
        const inner = hi >= 0 && Math.abs(x + cx - h.x) < hi;
        level[x] = Math.max(level[x], inner ? 2 : 1);
      }
    }
    let x = 0;
    while (x < SCREEN_W) {
      const v = level[x];
      let e = x + 1;
      while (e < SCREEN_W && level[e] === v) e++;
      if (v === 0) r.rect(x, sy, e - x, 1, 'black');
      else if (v === 1) r.dither(x, sy, e - x, 1, 'black', sy & 1);
      x = e;
    }
  }
}

/* ---------- the Giant's gravestones ---------- */

/** A gravestone that has landed: solid cover, and Bruno can push it like a crate. */
export class Gravestone extends Crate {
  draw(r: Renderer, cx: number, cy: number, alpha: number): void {
    const b = this.body;
    r.sprite(GRAVESTONE, GRAVE_PAL, b.px + (b.x - b.px) * alpha - cx, b.py + (b.y - b.py) * alpha - cy);
  }
}

/** A gravestone in the air: hurts on the way down, then stays as cover. */
export class ThrownStone implements Entity {
  kind = 'boulder';
  dead = false;
  body: Body;
  constructor(x: number, y: number, vx: number, vy: number) {
    this.body = makeBody(x, y, 16, 16);
    this.body.vx = vx;
    this.body.vy = vy;
  }
  get x() { return this.body.x; }
  get y() { return this.body.y; }
  get w() { return this.body.w; }
  get h() { return this.body.h; }
  update(world: World, dt: number): void {
    applyGravity(this.body, dt);
    stepBody(this.body, world.map, dt);
    if (this.body.hitWall) this.body.vx = 0;
    for (const p of world.players) if (overlaps(this.body, p) && this.body.vy > 0) p.hurt(world, this.centerX);
    if (this.body.onGround) {
      this.dead = true;
      world.add(new Gravestone(this.body.x, this.body.y));
      world.camera.shake(3, 0.15);
      audio.play('break');
      world.particles.burst(this.centerX, this.body.y + 14, 'grey', 6, 60);
    }
  }
  get centerX() {
    return this.body.x + 8;
  }
  draw(r: Renderer, cx: number, cy: number, alpha: number): void {
    const b = this.body;
    r.sprite(GRAVESTONE, GRAVE_PAL, b.px + (b.x - b.px) * alpha - cx, b.py + (b.y - b.py) * alpha - cy);
  }
}

/* ---------- the Gill creature's winch and geysers ---------- */

/** The sluice winch: only Pip's hands fit the mechanism. Turning it unlocks the sluice. */
export class Winch implements Entity {
  kind = 'winch';
  dead = false;
  layer = -1;
  w = 16;
  h = 16;
  turned = false;
  private spin = 0;
  private tooBig = 0;
  constructor(public x: number, public y: number) {}
  update(world: World, dt: number): void {
    if (this.spin > 0) this.spin -= dt;
    if (this.tooBig > 0) this.tooBig -= dt;
    const turner = this.turned ? null : world.playerIn(this);
    if (!turner) return;
    if ((turner.p2 ? turner.kidId : world.squad.active) === 'little') {
      this.turned = true;
      this.spin = 1.2;
      audio.play('confirm');
      world.camera.shake(2, 0.2);
    } else this.tooBig = 1;
  }
  draw(r: Renderer, cx: number, cy: number): void {
    const f = this.spin > 0 ? Math.floor(this.spin * 10) % 2 : this.turned ? 1 : 0;
    r.sprite(WINCH.frames[f], WINCH_PAL, this.x - cx, this.y - cy);
    if (this.tooBig > 0) {
      // centred over the winch, but kept inside the safe area
      const text = 'ONLY PIP FITS';
      const w = measure('label', text);
      const x = Math.max(SAFE.x, Math.min(SAFE.x + SAFE.w - w, Math.round(this.x + 8 - cx - w / 2)));
      write(r, 'label', text, x, this.y - 12 - cy);
    }
    else if (!this.turned) r.marker('!', this.x + 4 - cx, this.y - 10 - cy, 'accent');
  }
}

/** A water spout: bubbles where it will rise, then a column that hurts and throws you up. */
export class Geyser implements Entity {
  static WARN = 0.7;
  static SPOUT = 0.6;
  static HEIGHT = 72;
  kind = 'geyser';
  dead = false;
  layer = 4;
  w = 14;
  h = Geyser.HEIGHT;
  y: number;
  private t = 0;
  constructor(public x: number, private surface: number) {
    this.y = surface - Geyser.HEIGHT;
  }
  get spouting(): boolean {
    return this.t >= Geyser.WARN;
  }
  update(world: World, dt: number): void {
    this.t += dt;
    if (!this.spouting) {
      if (rand() < 0.5) world.particles.sparkle(this.x + rand() * this.w, this.surface - 1, 'white');
      return;
    }
    if (this.t - dt < Geyser.WARN) audio.play('splash');
    for (const p of world.players) if (overlaps(this, p) && p.hurt(world, this.x + this.w / 2)) (p as unknown as { body: { vy: number } }).body.vy = -260;
    if (this.t > Geyser.WARN + Geyser.SPOUT) this.dead = true;
  }
  draw(r: Renderer, cx: number, cy: number): void {
    if (!this.spouting) return;
    const k = Math.min(1, (this.t - Geyser.WARN) / 0.15);
    const h = Math.round(Geyser.HEIGHT * k);
    const top = this.surface - h;
    r.rect(this.x + 3 - cx, top - cy, this.w - 6, h, 'iceBlue');
    r.dither(this.x - cx, top - cy, this.w, h, 'white', Math.floor(this.t * 20) & 1);
    r.rect(this.x + 1 - cx, top - 2 - cy, this.w - 2, 3, 'white');
  }
}

export const ARENA_ART: { id: string; sprites: Sprite[]; pal: ReturnType<typeof pal> }[] = [
  { id: 'candle', sprites: [CANDLE, ...CANDLE_LIT.frames], pal: CANDLE_PAL },
  { id: 'gravestone', sprites: [GRAVESTONE], pal: GRAVE_PAL },
  { id: 'winch', sprites: WINCH.frames, pal: WINCH_PAL },
];
