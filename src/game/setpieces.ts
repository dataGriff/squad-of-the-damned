/**
 * Set-piece mechanics (#71): the things that make each night play
 * differently. Crumbling floors and phantom platforms are tiles (see
 * NightScene); these are the objects:
 *
 *   chandelier  mansion    shoot the chain and it crushes whatever is below
 *   fog         graveyard  hides what is in it until you are close
 *   sprinkler   suburb     sprays on a cycle and shoves you back
 *   flood       sewer      slime rises behind you once you step in
 *   current     drain      the water pushes you one way
 *   surge       drain      the channel floods on a cycle; run between surges
 */
import type { Renderer } from '../engine/render';
import { overlaps } from '../engine/physics';
import { audio } from '../engine/audio';
import { rand } from '../engine/random';
import type { MapObject, TileMap } from '../engine/tilemap';
import { TILE } from '../engine/constants';
import type { Entity, World } from './world';
import { Enemy } from './enemies/base';
import { CHANDELIER } from './art/landmarks';
import { CHANDELIER_PAL, SPRINKLER, SPRINKLER_PAL } from './art/items';
import type { Colour } from './design/tokens';

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Mansion: a chandelier hanging on a chain. A shot into it (from a balcony,
 * since it hangs above head height) brings it down on whatever is below.
 */
export class Chandelier implements Entity {
  kind = 'chandelier';
  dead = false;
  hostile = true; // shots look for hostile things to hit
  x: number;
  y = 0;
  w = 32;
  h: number;
  /** Centre of the chandelier, and the top of its sprite. */
  private ax: number;
  cy: number;
  private vy = 0;
  state: 'hanging' | 'falling' | 'down' = 'hanging';
  constructor(x: number, y: number) {
    this.ax = x + 8;
    this.x = this.ax - 16;
    this.cy = y;
    // the target: the chain from the ceiling and the chandelier itself
    this.h = y + CHANDELIER.h - 4;
  }
  hit(world: World): boolean {
    if (this.state !== 'hanging') return false;
    this.state = 'falling';
    this.h = 0; // no longer a target
    audio.play('break');
    world.particles.burst(this.ax, this.cy, 'yellow', 6, 50);
    return true;
  }
  /** Where it lands and hurts. */
  get crushRect(): Rect {
    return { x: this.ax - CHANDELIER.w / 2 + 4, y: this.cy + 8, w: CHANDELIER.w - 8, h: CHANDELIER.h - 8 };
  }
  update(world: World, dt: number): void {
    if (this.state !== 'falling') return;
    this.vy += 700 * dt;
    this.cy += this.vy * dt;
    const r = this.crushRect;
    for (const e of world.entities) if (e instanceof Enemy && !e.dead && overlaps(e.body, r)) e.hit(world, 'melee', 99, this.ax);
    for (const p of world.players) if (overlaps(p, r)) p.hurt(world, this.ax);
    if (world.map.rectSolid(r.x + 4, this.cy + CHANDELIER.h - 2, r.w - 8, 2)) {
      this.state = 'down';
      this.cy = Math.floor((this.cy + CHANDELIER.h) / 16) * 16 - CHANDELIER.h + 2;
      audio.play('bomb');
      world.camera.shake(3, 0.25);
      world.particles.burst(this.ax, this.cy + CHANDELIER.h - 4, 'yellow', 12, 90);
    }
  }
  draw(r: Renderer, cx: number, cy: number): void {
    if (this.state === 'hanging') for (let y = 0; y < this.cy; y += 2) r.rect(this.ax - 1 - cx, y - cy, 2, 1, 'rust');
    r.sprite(CHANDELIER, CHANDELIER_PAL, this.ax - CHANDELIER.w / 2 - cx, this.cy - cy);
  }
}

/** Graveyard: a fog bank. It hides what is inside except close around the player. */
export class Fog implements Entity {
  kind = 'fog';
  dead = false;
  /** Drawn over enemies and props, under the HUD. */
  layer = 5;
  private t = 0;
  constructor(public x: number, public y: number, public w: number, public h: number) {}
  update(world: World, dt: number): void {
    this.t += dt;
    this.playerX = world.player.centerX;
    this.playerY = world.player.centerY;
  }
  /** How far around the player the fog thins. */
  static CLEAR = 30;
  playerX = 0;
  playerY = 0;
  draw(r: Renderer, cx: number, cy: number): void {
    const drift = Math.floor(this.t * 4) % 2;
    for (let yy = 0; yy < this.h; yy++) {
      const sy = this.y + yy;
      // a thin, broken lid over a thicker body
      if (yy < 6 && (yy + drift) % 3) continue;
      // ragged sides that drift with the night air
      const wob = Math.round(Math.sin(sy * 0.21 + this.t * 0.8) * 5 + Math.sin(sy * 0.07 - this.t * 0.5) * 3);
      const left = this.x + 8 + wob;
      const right = this.x + this.w - 8 - wob;
      const dy = sy - this.playerY;
      const half = Math.abs(dy) < Fog.CLEAR ? Math.sqrt(Fog.CLEAR * Fog.CLEAR - dy * dy) : -1;
      const strips: [number, number][] = half < 0 ? [[left, right]] : [[left, this.playerX - half], [this.playerX + half, right]];
      for (const [a, b] of strips) {
        const x0 = Math.max(left, Math.round(a));
        const x1 = Math.min(right, Math.round(b));
        if (x1 > x0) r.dither(x0 - cx, sy - cy, x1 - x0, 1, 'grey', (yy + drift) & 1);
      }
    }
  }
}

/** Suburb: a garden sprinkler. Off, a warning spit, then a column of spray that shoves you back. */
export class Sprinkler implements Entity {
  kind = 'sprinkler';
  dead = false;
  layer = 1;
  w = 16;
  h = 8;
  t: number;
  static OFF = 1.6;
  static WARN = 0.5;
  static ON = 1.3;
  constructor(public x: number, public y: number, phase = 0) {
    this.t = phase;
  }
  get spraying(): boolean {
    return this.t % this.period >= Sprinkler.OFF + Sprinkler.WARN;
  }
  get warning(): boolean {
    const p = this.t % this.period;
    return p >= Sprinkler.OFF && p < Sprinkler.OFF + Sprinkler.WARN;
  }
  private get period(): number {
    return Sprinkler.OFF + Sprinkler.WARN + Sprinkler.ON;
  }
  /** The spray: three tiles tall above the head. */
  get column(): Rect {
    return { x: this.x + 2, y: this.y - 48, w: 12, h: 52 };
  }
  update(world: World, dt: number): void {
    const was = this.spraying;
    this.t += dt;
    if (this.spraying && !was) audio.play('splash');
    if (this.warning && rand() < 0.3) world.particles.emit({ x: this.x + 8, y: this.y, vx: (rand() - 0.5) * 30, vy: -40, life: 0.3, colour: 'iceBlue', size: 1, gravity: 200, kind: 'drop' });
    if (this.spraying) {
      if (rand() < 0.8) world.particles.emit({ x: this.x + 4 + rand() * 8, y: this.y - 2, vx: (rand() - 0.5) * 40, vy: -140 - rand() * 60, life: 0.4, colour: rand() < 0.5 ? 'iceBlue' : 'white', size: 1, gravity: 300, kind: 'drop' });
      for (const p of world.players) if (overlaps(p, this.column)) p.shove(this.x + 8, 1.1);
    }
  }
  draw(r: Renderer, cx: number, cy: number): void {
    if (this.spraying) {
      const c = this.column;
      r.dither(c.x + 3 - cx, c.y - cy, 6, c.h - 4, 'iceBlue', Math.floor(this.t * 12) & 1);
      r.rect(c.x + 5 - cx, c.y + 8 - cy, 2, c.h - 12, 'white');
    }
    r.sprite(SPRINKLER, SPRINKLER_PAL, this.x - cx, this.y - cy);
  }
}

/** Shared drawing for rising water: a solid surface line over a dithered body. */
function drawWater(r: Renderer, rect: Rect, surface: number, cx: number, cy: number, body: Colour, top: Colour, phase: number): void {
  const h = rect.y + rect.h - surface;
  if (h <= 0) return;
  r.dither(rect.x - cx, surface - cy, rect.w, h, body, phase & 1);
  r.rect(rect.x - cx, surface - cy, rect.w, 1, top);
  for (let x = rect.x + (phase * 3) % 8; x < rect.x + rect.w; x += 8) r.rect(x - cx, surface - 1 - cy, 3, 1, top);
}

/** Sewer: once you step in, slime rises from the bottom of the zone to its top. Under it, it hurts. */
export class Flood implements Entity {
  kind = 'flood';
  dead = false;
  layer = 4;
  started = false;
  surface: number;
  private t = 0;
  constructor(public x: number, public y: number, public w: number, public h: number, private speed: number) {
    this.surface = y + h;
  }
  update(world: World, dt: number): void {
    this.t += dt;
    if (!this.started && world.players.some((p) => p.centerX > this.x + 8 && p.centerX < this.x + this.w)) {
      this.started = true;
      audio.play('splash');
      world.camera.shake(2, 0.4);
    }
    if (this.started) this.surface = Math.max(this.y, this.surface - this.speed * dt);
    for (const p of world.players) if (this.started && p.centerY > this.surface + 4 && p.centerX > this.x && p.centerX < this.x + this.w) p.hurt(world, p.centerX);
    if (this.started && rand() < 0.2) world.particles.emit({ x: this.x + rand() * this.w, y: this.surface, vx: 0, vy: -20, life: 0.5, colour: 'lime', size: 1, gravity: -10, kind: 'spark' });
  }
  draw(r: Renderer, cx: number, cy: number): void {
    drawWater(r, this, this.surface, cx, cy, 'green', 'lime', Math.floor(this.t * 6));
  }
}

/** Drain: water that carries you one way (negative force: to the left). */
export class Current implements Entity {
  kind = 'current';
  dead = false;
  private t = 0;
  constructor(public x: number, public y: number, public w: number, public h: number, private force: number) {}
  update(world: World, dt: number): void {
    this.t += dt;
    for (const p of world.players) if (overlaps(p, this)) p.push = this.force;
    if (rand() < 0.5) {
      const x = this.force < 0 ? this.x + this.w : this.x;
      world.particles.emit({ x, y: this.y + 4 + rand() * (this.h - 8), vx: this.force * 1.6, vy: 0, life: (this.w / Math.abs(this.force * 1.6)) * 0.9, colour: 'iceBlue', size: 1, gravity: 0, kind: 'square' });
    }
  }
  draw(): void {}
}

/** Drain: the channel floods on a cycle (calm, a rumble, then a surge that knocks you back). */
export class Surge implements Entity {
  kind = 'surge';
  dead = false;
  layer = 4;
  t: number;
  static CALM = 2.6;
  static WARN = 0.9;
  static FLOOD = 1.8;
  constructor(public x: number, public y: number, public w: number, public h: number, private dir: number, phase = 0) {
    this.t = phase;
  }
  private get period(): number {
    return Surge.CALM + Surge.WARN + Surge.FLOOD;
  }
  /** 0 when calm, rising to 1 at the height of the surge. */
  get level(): number {
    const p = this.t % this.period;
    if (p < Surge.CALM + Surge.WARN) return 0;
    const f = (p - Surge.CALM - Surge.WARN) / Surge.FLOOD;
    return f < 0.25 ? f / 0.25 : f > 0.75 ? (1 - f) / 0.25 : 1;
  }
  get warning(): boolean {
    const p = this.t % this.period;
    return p >= Surge.CALM && p < Surge.CALM + Surge.WARN;
  }
  get surface(): number {
    return this.y + this.h - this.h * this.level;
  }
  update(world: World, dt: number): void {
    const was = this.level > 0;
    this.t += dt;
    if (this.warning) world.camera.shake(1, 0.05);
    if (this.level > 0 && !was) audio.play('splash');
    for (const p of world.players)
      if (this.level > 0.3 && p.centerX > this.x && p.centerX < this.x + this.w && p.centerY > this.surface) {
        p.push = this.dir * 160;
        p.hurt(world, p.centerX - this.dir * 10);
      }
  }
  draw(r: Renderer, cx: number, cy: number): void {
    drawWater(r, this, this.surface, cx, cy, 'skyBlue', 'white', Math.floor(this.t * 8));
    if (this.warning) r.marker('!', this.x + (this.dir < 0 ? this.w - 12 : 4) - cx, this.y + this.h - 20 - cy, 'accent');
  }
}

/**
 * Crumbling floors (#71): standing on one starts it shaking; it falls away a
 * moment later and comes back a few seconds after that, once nobody is
 * standing where it was. Tiles of kind 'crumble' (gid 16).
 */
export class CrumbleFloors {
  static SHAKE = 0.45;
  static GONE = 3;
  static GID = 16;
  private tiles = new Map<number, { t: number; gone: boolean }>();
  clear(): void {
    this.tiles.clear();
  }
  shaking(map: TileMap, tx: number, ty: number): boolean {
    const c = this.tiles.get(ty * map.width + tx);
    return !!c && !c.gone;
  }
  update(map: TileMap, body: Rect & { onGround: boolean }, dt: number, onFall: (tx: number, ty: number) => void = () => {}): void {
    if (body.onGround) {
      const ty = Math.floor((body.y + body.h + 1) / TILE);
      for (let tx = Math.floor(body.x / TILE); tx <= Math.floor((body.x + body.w - 1) / TILE); tx++) {
        const k = ty * map.width + tx;
        if (map.kindAt(tx, ty) === 'crumble' && !this.tiles.has(k)) this.tiles.set(k, { t: CrumbleFloors.SHAKE, gone: false });
      }
    }
    for (const [k, c] of this.tiles) {
      c.t -= dt;
      if (c.t > 0) continue;
      const tx = k % map.width;
      const ty = Math.floor(k / map.width);
      if (!c.gone) {
        map.setTile(tx, ty, 0);
        c.gone = true;
        c.t = CrumbleFloors.GONE;
        onFall(tx, ty);
      } else if (!overlaps(body, { x: tx * TILE, y: ty * TILE, w: TILE, h: TILE })) {
        map.setTile(tx, ty, CrumbleFloors.GID);
        this.tiles.delete(k);
      }
    }
  }
}

/** Set-piece objects from the map (#71). Zones carry their size; options come from props. */
export function spawnSetPiece(o: MapObject): Entity | null {
  switch (o.type) {
    case 'chandelier':
      return new Chandelier(o.x, o.y);
    case 'fog':
      return new Fog(o.x, o.y, o.w, o.h);
    case 'sprinkler':
      return new Sprinkler(o.x, o.y + o.h - 8, Number(o.props.phase ?? 0));
    case 'flood':
      return new Flood(o.x, o.y, o.w, o.h, Number(o.props.speed ?? 14));
    case 'current':
      return new Current(o.x, o.y, o.w, o.h, Number(o.props.force ?? -50));
    case 'surge':
      return new Surge(o.x, o.y, o.w, o.h, Number(o.props.dir ?? -1), Number(o.props.phase ?? 0));
    default:
      return null;
  }
}
