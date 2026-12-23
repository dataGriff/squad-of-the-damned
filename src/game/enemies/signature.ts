/**
 * Signature enemies (#73): one per night, each asking for a particular kid.
 *
 * - Suit of armour (mansion): stands like the props until you pass, then
 *   marches. Shots spark off; Bruno's punch knocks it over.
 * - Ghost (graveyard): drifts through walls and only shows in a lightning
 *   flash (or as two eyes close up). Mo's garlic reveals and stuns it; while
 *   it's hidden, shots pass straight through.
 * - Crow (suburb): waits on a perch, then dives in an arc through where you
 *   were. Casey shoots it mid-dive.
 * - Mummified rat (sewer): any hit knocks it apart, and it pulls itself back
 *   together. Only silver or garlic keeps it down.
 * - Eel (storm drain): lurks in the water and lunges out at the edge. Pip's
 *   double jump clears it; or bait it and cross while it sulks.
 * - Guest (hotel, #80): invisible. You see its footprints and the teacup it
 *   carries. Mo's garlic flour coats it; then anything hits it.
 */
import { anim } from '../../engine/sprites';
import { applyGravity, stepBody } from '../../engine/physics';
import type { Renderer } from '../../engine/render';
import { audio } from '../../engine/audio';
import { rand } from '../../engine/random';
import { FLASH_PAL } from '../art/common';
import {
  ARMOUR, ARMOUR_DOWN, ARMOUR_PAL, CROW, CROW_DEAD, CROW_PAL, EEL_DEAD, EEL_EYES, EEL_PAL, EEL_RISE, EEL_STRIKE,
  GHOST, GHOST_EYES, GHOST_FADE, GHOST_PAL, GUEST, GUEST_GONE, GUEST_PAL, MUMRAT, MUMRAT_DUST, MUMRAT_PAL,
} from '../art/signature';
import { TEACUP, TEACUP_PAL } from '../art/monsters';
import { Footprints } from '../hotel';
import type { Weakness } from '../manual';
import type { World } from '../world';
import { Enemy } from './base';

type HitKind = Weakness | 'melee' | 'pebble';

/* ------------------------------------------------------------------ */

export class Armour extends Enemy {
  static WAKE_RANGE = 56;
  static WAKE_TIME = 0.6;
  state: 'still' | 'waking' | 'march' = 'still';
  private t = 0;
  constructor(x: number, y: number) {
    super(x, y, { w: 12, h: 30, hp: 1, speed: 26, aggroRange: Armour.WAKE_RANGE, colour: 'lightGrey', anims: ARMOUR, pal: ARMOUR_PAL });
    this.anim.play('still');
  }
  protected corpse() {
    return { sprite: ARMOUR_DOWN, vx: 25, vy: -60, gravity: 500, life: 1.2 };
  }
  wake(world: World): void {
    if (this.state !== 'still') return;
    this.state = 'waking';
    this.t = Armour.WAKE_TIME;
    this.dir = Math.sign(world.nearestPlayer(this.centerX, this.centerY).centerX - this.centerX) || -1;
    this.anim.play('wake');
    audio.play('push');
  }
  hit(world: World, kind: HitKind, damage: number, fromX: number): boolean {
    if (this.dead) return false;
    if (kind === 'melee') {
      // Bruno knocks it flat
      world.camera.shake(2, 0.12);
      audio.play('break');
      return super.hit(world, kind, Math.max(damage, this.hp), fromX);
    }
    // anything else sparks off the steel, and wakes it if it was pretending
    world.particles.burst(fromX < this.centerX ? this.body.x : this.body.x + this.body.w, this.body.y + 12, 'yellow', 4, 60);
    audio.play('tick');
    this.wake(world);
    return true;
  }
  think(world: World, dt: number): void {
    const { dx, dy } = this.senses(world);
    this.t -= dt;
    if (this.state === 'still') {
      applyGravity(this.body, dt);
      stepBody(this.body, world.map, dt);
      if (Math.abs(dx) < Armour.WAKE_RANGE && Math.abs(dy) < 40) this.wake(world);
      return;
    }
    if (this.state === 'waking') {
      if (this.t <= 0) {
        this.state = 'march';
        this.anim.play('march');
      }
      return;
    }
    this.patrol(world, dt);
  }
  contact(world: World): void {
    if (this.state !== 'still') super.contact(world);
  }
}

/* ------------------------------------------------------------------ */

export class Ghost extends Enemy {
  static REVEAL = 3;
  static EYES_RANGE = 48;
  /** Seconds left of being shown up by garlic. */
  revealed = 0;
  private lit = false;
  private near = false;
  private t = rand() * 6;
  constructor(x: number, y: number) {
    super(x, y, { w: 12, h: 14, hp: 2, speed: 22, aggroRange: 110, flying: true, colour: 'white', anims: GHOST, pal: GHOST_PAL });
    this.body.ghost = true;
  }
  protected corpse() {
    return { sprite: GHOST_FADE, vx: 0, vy: -30, gravity: 0, life: 0.6 };
  }
  get visible(): boolean {
    return this.revealed > 0 || this.lit;
  }
  hit(world: World, kind: HitKind, damage: number, fromX: number): boolean {
    if (this.dead) return false;
    if (kind === 'garlic') this.revealed = Ghost.REVEAL;
    else if (!this.visible) return false; // passes straight through
    return super.hit(world, kind, damage, fromX);
  }
  update(world: World, dt: number): void {
    this.lit = world.lightning > 0;
    if (this.revealed > 0) this.revealed -= dt;
    super.update(world, dt);
  }
  think(world: World, dt: number): void {
    this.t += dt;
    const { dx, dy, dist } = this.senses(world);
    this.near = dist < Ghost.EYES_RANGE;
    const b = this.body;
    b.px = b.x;
    b.py = b.y;
    if (this.aggro) {
      b.x += (dx / (dist || 1)) * this.opts.speed * dt;
      b.y += (dy / (dist || 1)) * this.opts.speed * dt;
      this.dir = Math.sign(dx) || this.dir;
    } else {
      b.x += Math.sin(this.t * 0.7) * 10 * dt;
      b.y = this.spawnY + Math.sin(this.t * 2) * 4;
    }
    this.anim.play(this.aggro && this.visible ? 'moan' : 'drift');
  }
  draw(r: Renderer, cx: number, cy: number, alpha: number): void {
    // blink out over the last half second of a reveal
    if (this.visible && !(this.revealed > 0 && this.revealed < 0.5 && !this.lit && Math.floor(this.revealed * 16) % 2)) return super.draw(r, cx, cy, alpha);
    if (!this.near) return;
    const b = this.body;
    const x = b.px + (b.x - b.px) * alpha - cx + b.w / 2 - GHOST_EYES.w / 2;
    const y = b.py + (b.y - b.py) * alpha - cy + b.h - GHOST_EYES.h;
    r.sprite(GHOST_EYES, GHOST_PAL, x, y, this.dir > 0);
  }
}

/* ------------------------------------------------------------------ */

export class Crow extends Enemy {
  static WINDUP = 0.4;
  static DIVE_TIME = 1.1;
  static COOLDOWN = 1.6;
  state: 'perch' | 'windup' | 'dive' | 'return' = 'perch';
  private t = 0;
  private cool = 0;
  private u = 0;
  private from = { x: 0, y: 0 };
  private to = { x: 0, y: 0 };
  private depth = 0;
  private perch: { x: number; y: number };
  constructor(x: number, y: number) {
    super(x, y, { w: 12, h: 8, hp: 1, speed: 80, aggroRange: 110, flying: true, colour: 'grey', anims: CROW, pal: CROW_PAL });
    this.perch = { x: this.body.x, y: this.body.y };
  }
  protected corpse() {
    return { sprite: CROW_DEAD, vx: 30, vy: -80, gravity: 500, life: 0.9 };
  }
  think(world: World, dt: number): void {
    const { dx, dy } = this.senses(world);
    const b = this.body;
    b.px = b.x;
    b.py = b.y;
    this.t -= dt;
    this.cool -= dt;
    switch (this.state) {
      case 'perch':
        this.anim.play('perch');
        this.dir = Math.sign(dx) || this.dir;
        if (this.aggro && this.cool <= 0 && dy > -8) {
          this.state = 'windup';
          this.t = Crow.WINDUP;
          this.anim.play('flap');
          audio.play('caw');
        }
        break;
      case 'windup':
        if (this.t <= 0) {
          // an arc from here, down through where you are, and up the far side
          const p = world.nearestPlayer(b.x, b.y);
          this.state = 'dive';
          this.u = 0;
          this.from = { x: b.x, y: b.y };
          const tx = p.centerX - b.w / 2;
          this.to = { x: b.x + 2 * (tx - b.x), y: b.y };
          this.depth = Math.max(8, p.centerY - b.h / 2 - b.y);
          this.anim.play('dive');
        }
        break;
      case 'dive':
        this.u = Math.min(1, this.u + dt / Crow.DIVE_TIME);
        b.x = this.from.x + (this.to.x - this.from.x) * this.u;
        b.y = this.from.y + 4 * this.depth * this.u * (1 - this.u);
        this.dir = Math.sign(this.to.x - this.from.x) || this.dir;
        if (this.u >= 1) {
          this.state = 'return';
          this.anim.play('fly');
        }
        break;
      case 'return': {
        const ex = this.perch.x - b.x;
        const ey = this.perch.y - b.y;
        const d = Math.hypot(ex, ey);
        const step = this.opts.speed * dt;
        if (d <= step) {
          b.x = this.perch.x;
          b.y = this.perch.y;
          this.state = 'perch';
          this.cool = Crow.COOLDOWN;
        } else {
          b.x += (ex / d) * step;
          b.y += (ey / d) * step;
          this.dir = Math.sign(ex) || this.dir;
        }
        break;
      }
    }
  }
}

/* ------------------------------------------------------------------ */

export class MumRat extends Enemy {
  static HEAP_TIME = 2.5;
  static STIR_TIME = 0.6;
  state: 'run' | 'heap' | 'stir' = 'run';
  private t = 0;
  constructor(x: number, y: number) {
    super(x, y, { w: 14, h: 6, hp: 1, speed: 55, aggroRange: 70, colour: 'tan', anims: MUMRAT, pal: MUMRAT_PAL });
  }
  protected corpse() {
    return { sprite: MUMRAT_DUST, vx: 0, vy: 0, gravity: 0, life: 0.6 };
  }
  hit(world: World, kind: HitKind, damage: number, fromX: number): boolean {
    if (this.dead) return false;
    // silver and garlic put it down for good
    if (kind === 'silver' || kind === 'garlic') return super.hit(world, kind, Math.max(damage, this.hp), fromX);
    if (this.state !== 'run') return false; // just a heap of bandages
    this.state = 'heap';
    this.t = MumRat.HEAP_TIME;
    this.flashTime = 0.1;
    this.anim.play('heap');
    audio.play('hit');
    world.particles.burst(this.centerX, this.centerY, 'tan', 5, 60);
    return true;
  }
  think(world: World, dt: number): void {
    this.t -= dt;
    const b = this.body;
    if (this.state !== 'run') {
      b.vx = 0;
      applyGravity(b, dt);
      stepBody(b, world.map, dt);
      if (this.t > 0) return;
      if (this.state === 'heap') {
        this.state = 'stir';
        this.t = MumRat.STIR_TIME;
        this.anim.play('stir');
      } else {
        this.state = 'run';
        this.hp = this.opts.hp;
        this.anim.play('run');
      }
      return;
    }
    const { dx } = this.senses(world);
    if (this.aggro && b.onGround) this.dir = Math.sign(dx) || this.dir;
    this.patrol(world, dt, this.aggro ? this.opts.speed * 1.5 : this.opts.speed);
  }
  contact(world: World): void {
    if (this.state === 'run') super.contact(world);
  }
}

/* ------------------------------------------------------------------ */

export class Eel extends Enemy {
  static RANGE = 40;
  static REACH = 34;
  static WINDUP = 0.45;
  static LUNGE_TIME = 0.6;
  static REST = 1.4;
  state: 'lurk' | 'windup' | 'lunge' | 'rest' = 'lurk';
  /** Pixels of eel out of the water. */
  out = 0;
  surface = NaN;
  private t = 0;
  private u = 0;
  constructor(x: number, y: number) {
    super(x, y, { w: 8, h: 4, hp: 2, speed: 0, aggroRange: Eel.RANGE, flying: true, colour: 'olive', anims: { rise: anim(EEL_RISE, 1) }, pal: EEL_PAL });
    this.hostile = false;
  }
  protected corpse() {
    return { sprite: EEL_DEAD, vx: 10, vy: -40, gravity: 400, life: 0.8 };
  }
  /** The top of the water the eel lives in. */
  private findSurface(world: World): number {
    const tx = Math.floor(this.centerX / 16);
    let ty = Math.floor((this.body.y + this.body.h - 1) / 16);
    while (ty > 0 && world.map.kindAt(tx, ty - 1) === 'water') ty--;
    return ty * 16 + 3;
  }
  think(world: World, dt: number): void {
    if (Number.isNaN(this.surface)) this.surface = this.findSurface(world);
    const p = world.nearestPlayer(this.centerX, this.centerY);
    const dx = p.centerX - this.centerX;
    this.t -= dt;
    switch (this.state) {
      case 'lurk': {
        // wading or at the edge, and not far overhead
        if (Math.abs(dx) < Eel.RANGE && p.y + p.h > this.surface - 80) {
          this.state = 'windup';
          this.t = Eel.WINDUP;
          this.dir = Math.sign(dx) || this.dir;
        }
        break;
      }
      case 'windup':
        if (rand() < 0.3) world.particles.sparkle(this.centerX + (rand() - 0.5) * 10, this.surface - 2, 'white');
        if (this.t <= 0) {
          this.state = 'lunge';
          this.u = 0;
          audio.play('splash');
        }
        break;
      case 'lunge':
        this.u = Math.min(1, this.u + dt / Eel.LUNGE_TIME);
        this.out = Math.round(Math.sin(this.u * Math.PI) * Eel.REACH);
        if (this.u >= 1) {
          this.state = 'rest';
          this.t = Eel.REST;
          this.out = 0;
        }
        break;
      case 'rest':
        if (this.t <= 0) this.state = 'lurk';
        break;
    }
    // the body is whatever is out of the water
    this.hostile = this.out > 6;
    this.body.h = Math.max(4, this.out);
    this.body.y = this.surface - this.body.h;
  }
  contact(world: World): void {
    if (this.hostile) super.contact(world);
  }
  draw(r: Renderer, cx: number, cy: number, _alpha: number): void {
    if (Number.isNaN(this.surface)) return;
    const x = this.centerX - cx;
    const pal = this.flashTime > 0 ? FLASH_PAL : EEL_PAL;
    if (this.out <= 2) {
      if (this.state === 'lurk' || this.state === 'windup') r.sprite(EEL_EYES, pal, x - EEL_EYES.w / 2, this.surface - cy - (this.state === 'windup' ? 3 : 1), this.dir > 0);
      return;
    }
    const s = this.out >= Eel.REACH - 2 ? EEL_STRIKE : EEL_RISE[Math.min(EEL_RISE.length - 1, Math.max(0, Math.ceil(this.out / 4) - 1))];
    const h = Math.min(s.h, this.out);
    r.sprite(s, pal, x - s.w / 2, this.surface - h - cy, this.dir > 0);
  }
}

/* ------------------------------------------------------------------ */

/**
 * The invisible guest (#80): wanders the corridors in slippers you can't see.
 * Footprints and a floating teacup give it away. Flour (Mo's garlic) shows it
 * up for a few seconds; until then shots pass straight through.
 */
export class Guest extends Enemy {
  static FLOURED = 4;
  floured = 0;
  prints = new Footprints();
  private t = rand() * 6;
  constructor(x: number, y: number) {
    super(x, y, { w: 12, h: 22, hp: 2, speed: 30, aggroRange: 100, colour: 'white', anims: GUEST, pal: GUEST_PAL });
  }
  protected corpse() {
    return { sprite: GUEST_GONE, vx: 0, vy: 0, gravity: 0, life: 0.8 };
  }
  get visible(): boolean {
    return this.floured > 0;
  }
  hit(world: World, kind: HitKind, damage: number, fromX: number): boolean {
    if (this.dead) return false;
    if (kind === 'garlic') {
      this.floured = Guest.FLOURED;
      world.particles.burst(this.centerX, this.centerY, 'white', 8, 50);
    } else if (!this.visible) return false; // passes straight through
    return super.hit(world, kind, damage, fromX);
  }
  update(world: World, dt: number): void {
    if (this.floured > 0) this.floured -= dt;
    this.prints.update(dt);
    super.update(world, dt);
    const b = this.body;
    this.prints.step(this.centerX, b.y + b.h, this.dir, b.onGround);
  }
  think(world: World, dt: number): void {
    this.t += dt;
    const { dx } = this.senses(world);
    if (this.aggro && this.body.onGround) this.dir = Math.sign(dx) || this.dir;
    this.patrol(world, dt, this.aggro ? this.opts.speed * 1.5 : this.opts.speed);
  }
  draw(r: Renderer, cx: number, cy: number, alpha: number): void {
    this.prints.draw(r, cx, cy);
    if (this.visible && !(this.floured < 0.5 && Math.floor(this.floured * 16) % 2)) return super.draw(r, cx, cy, alpha);
    // the teacup, carried at hand height, bobbing as it walks
    const b = this.body;
    const x = b.px + (b.x - b.px) * alpha - cx + b.w / 2 + (this.dir > 0 ? 3 : -9);
    const y = b.py + (b.y - b.py) * alpha - cy + 11 + Math.round(Math.sin(this.t * 8));
    r.sprite(TEACUP, TEACUP_PAL, x, y, this.dir > 0);
    if (this.stunTime > 0) r.marker('*', x, y - 10, 'good');
  }
}

export function spawnSignature(type: string, x: number, y: number): Enemy | null {
  switch (type) {
    case 'armour':
      return new Armour(x, y + 16);
    case 'ghost':
      return new Ghost(x, y);
    case 'crow':
      return new Crow(x, y);
    case 'mumrat':
      return new MumRat(x, y);
    case 'eel':
      return new Eel(x, y);
    case 'guest':
      return new Guest(x, y);
    default:
      return null;
  }
}
