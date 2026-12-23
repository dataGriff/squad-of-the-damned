/**
 * Night 6, the hotel (#80): the pieces its invisible things share. You track
 * them by the footprints they leave and the things they carry; Mo's garlic
 * flour coats them and shows them up.
 */
import type { Renderer } from '../engine/render';
import { applyGravity, makeBody, overlaps, stepBody, type Body } from '../engine/physics';
import { audio } from '../engine/audio';
import { rand } from '../engine/random';
import { FOOTPRINT, FOOTPRINT_PAL, FOUNTAIN, FOUNTAIN_PAL, THROWN_CASE, SUITCASE_PAL } from './art/monsters';
import type { Damageable, Entity, World } from './world';
import type { Weakness } from './manual';

/** How long a footprint stays on the carpet, and how far apart steps are. */
export const PRINT_LIFE = 2.4;
const STRIDE = 9;

/** A trail of footprints: add one per stride as something walks; they fade. */
export class Footprints {
  prints: { x: number; y: number; t: number; dir: number }[] = [];
  private lastX: number | null = null;
  private side = 0;
  /** Call every tick with the walker's feet; it drops a print each stride while on the ground. */
  step(x: number, feet: number, dir: number, onGround: boolean): void {
    if (!onGround) {
      this.lastX = null;
      return;
    }
    if (this.lastX !== null && Math.abs(x - this.lastX) < STRIDE) return;
    this.lastX = x;
    this.side ^= 1;
    this.prints.push({ x: Math.round(x - 2 + (this.side ? 1 : -1)), y: Math.round(feet - 2 - this.side), t: 0, dir });
    if (this.prints.length > 24) this.prints.shift();
  }
  update(dt: number): void {
    for (const p of this.prints) p.t += dt;
    this.prints = this.prints.filter((p) => p.t < PRINT_LIFE);
  }
  draw(r: Renderer, cx: number, cy: number): void {
    for (const p of this.prints) {
      // blink out over the last half second
      if (p.t > PRINT_LIFE - 0.5 && Math.floor(p.t * 12) % 2) continue;
      r.sprite(FOOTPRINT, FOOTPRINT_PAL, p.x - cx, p.y - cy, p.dir > 0);
    }
  }
}

/** The lobby fountain (#80): the Invisible Man washes the flour off in it. Scenery, not solid. */
export class Fountain implements Entity {
  kind = 'fountain';
  dead = false;
  layer = 1;
  w = 32;
  h = 32;
  private t = 0;
  constructor(
    public x: number,
    public y: number,
  ) {}
  get centerX(): number {
    return this.x + this.w / 2;
  }
  update(_world: World, dt: number): void {
    this.t += dt;
  }
  /** A splash, when someone washes in it. */
  splash(world: World): void {
    for (let i = 0; i < 3; i++)
      world.particles.emit({ x: this.x + 4 + rand() * 24, y: this.y + 20, vx: (rand() - 0.5) * 60, vy: -60 - rand() * 40, life: 0.5, colour: 'skyBlue', size: 1, gravity: 300, kind: 'drop' });
  }
  draw(r: Renderer, cx: number, cy: number): void {
    r.sprite(FOUNTAIN[Math.floor(this.t * 8) % FOUNTAIN.length], FOUNTAIN_PAL, this.x - cx, this.y - cy);
  }
}

/** A case the Invisible Man throws: you see it lift and fly before you see him. */
export class ThrownCase implements Entity {
  kind = 'thrown';
  dead = false;
  layer = 5;
  body: Body;
  life = 3;
  constructor(x: number, y: number, vx: number, vy: number) {
    this.body = makeBody(x - 5, y - 4, 10, 8);
    this.body.vx = vx;
    this.body.vy = vy;
  }
  get x() { return this.body.x; }
  get y() { return this.body.y; }
  get w() { return this.body.w; }
  get h() { return this.body.h; }
  update(world: World, dt: number): void {
    this.life -= dt;
    applyGravity(this.body, dt, 0.7);
    stepBody(this.body, world.map, dt);
    if (this.body.onGround || this.body.hitWall || this.life <= 0) {
      this.dead = true;
      world.particles.burst(this.body.x + 5, this.body.y + 4, 'tan', 6, 70);
      audio.play('break');
      return;
    }
    for (const p of world.players)
      if (overlaps(this.body, p) && p.hurt(world, this.body.x + 5)) {
        this.dead = true;
        world.particles.burst(this.body.x + 5, this.body.y + 4, 'tan', 6, 70);
        return;
      }
  }
  draw(r: Renderer, cx: number, cy: number, alpha: number): void {
    const b = this.body;
    r.sprite(THROWN_CASE, SUITCASE_PAL, b.px + (b.x - b.px) * alpha - cx, b.py + (b.y - b.py) * alpha - cy, b.vx > 0);
  }
}

/**
 * Phase three (#76): footprints with nobody in them. They wander the lobby
 * like he does; flour shows there's nothing there and they're gone.
 */
export class Decoy implements Damageable {
  kind = 'decoy';
  dead = false;
  hostile = true;
  layer = 1;
  body: Body;
  dir: number;
  prints = new Footprints();
  private turn = 1 + rand() * 2;
  constructor(
    x: number,
    feet: number,
    private lo: number,
    private hi: number,
  ) {
    this.body = makeBody(x, feet - 28, 20, 28);
    this.dir = rand() < 0.5 ? -1 : 1;
  }
  get x() { return this.body.x; }
  get y() { return this.body.y; }
  get w() { return this.body.w; }
  get h() { return this.body.h; }
  hit(world: World, kind: Weakness | 'melee' | 'pebble'): boolean {
    if (kind !== 'garlic') return false; // there's nothing there to hit
    this.dead = true;
    world.particles.burst(this.body.x + 10, this.body.y + 14, 'white', 10, 60);
    audio.play('tick');
    return true;
  }
  update(world: World, dt: number): void {
    this.prints.update(dt);
    const b = this.body;
    this.turn -= dt;
    if (this.turn <= 0 || b.x < this.lo || b.x + b.w > this.hi) {
      this.dir = b.x < this.lo ? 1 : b.x + b.w > this.hi ? -1 : -this.dir;
      this.turn = 1 + rand() * 2;
    }
    b.vx = this.dir * 50;
    applyGravity(b, dt);
    stepBody(b, world.map, dt);
    this.prints.step(b.x + b.w / 2, b.y + b.h, this.dir, b.onGround);
  }
  draw(r: Renderer, cx: number, cy: number): void {
    this.prints.draw(r, cx, cy);
  }
}
