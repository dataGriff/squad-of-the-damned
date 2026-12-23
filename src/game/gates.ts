/**
 * Upgrade gates (#74): the things in cleared nights that only open once a kid
 * has learned a boss's trick, and the keepsakes behind them.
 *
 * - A **latch** lifts the iron bars beside it, but only when struck from
 *   behind: it sits flush against a wall, so only Casey's ricochet reaches it.
 * - A **bat curtain** parts while the garlic cloud that scattered it hangs in
 *   the air. A plain cloud is gone before anyone gets across; Mo's lingering
 *   one is not. When the bats come back, anyone inside is pushed out.
 * - Cracked floors (Bruno's ground pound) and tall shafts (Pip's wall jump)
 *   are tiles and walls, handled by the player.
 */
import type { Renderer } from '../engine/render';
import { overlaps } from '../engine/physics';
import { audio } from '../engine/audio';
import { defineSprite } from '../engine/sprites';
import { TILE } from '../engine/constants';
import type { TileMap } from '../engine/tilemap';
import { rand } from '../engine/random';
import { pal } from './palette';
import { BAT, BAT_PAL } from './art/monsters';
import { StunCloud } from './projectiles';
import type { Damageable, Entity, World } from './world';

const S = defineSprite;

/* ------------------------------------------------------------------ */
/* Art                                                                 */
/* ------------------------------------------------------------------ */

/** A latch bolted to the wall on its right: the bar points away from the wall, down when shut. */
export const LATCH = S('latch', [
  '....11',
  '...121',
  '..1221',
  '.12331',
  '.12331',
  '..1221',
  '...121',
  '...121',
  '..1231',
  '..1231',
  '.12331',
  '.1231.',
  '1231..',
  '131...',
  '11....',
  '......',
]);
export const LATCH_OPEN = S('latch_open', [
  '11....',
  '131...',
  '1231..',
  '.1231.',
  '.12331',
  '..1231',
  '..1231',
  '...121',
  '...121',
  '..1221',
  '.12331',
  '.12331',
  '..1221',
  '...121',
  '....11',
  '......',
]);
export const LATCH_PAL = pal('black', 'rust', 'yellow');

/** A keepsake: a small gold star badge, the squad's own. */
export const KEEPSAKE = S('keepsake', [
  '.......11.......',
  '......1331......',
  '......1331......',
  '.....133331.....',
  '1111113333111111',
  '1333333223333331',
  '.13333233233331.',
  '..133332233331..',
  '...1333333331...',
  '...1333113331...',
  '..133331.13331..',
  '..13331...1331..',
  '.1331.....1331..',
  '.131.......131..',
  '.11.........11..',
  '................',
]);
export const KEEPSAKE_PAL = pal('black', 'orange', 'yellow');

export const GATE_ART = [
  { id: 'latch', sprites: [LATCH, LATCH_OPEN], pal: LATCH_PAL },
  { id: 'keepsake', sprites: [KEEPSAKE], pal: KEEPSAKE_PAL },
];

/* ------------------------------------------------------------------ */
/* The latch and its bars (Casey's ricochet)                           */
/* ------------------------------------------------------------------ */

/** How far (tiles) a latch reaches for the bars it lifts. */
const LATCH_REACH = 10;

export class Latch implements Entity, Damageable {
  kind = 'latch';
  dead = false;
  hostile = true;
  open = false;
  w = 6;
  h = 16;
  x: number;
  y: number;
  /** The wall it is bolted to: 1 on its right, -1 on its left. */
  wall = 1;
  private placed = false;
  constructor(
    private tx: number,
    private ty: number,
  ) {
    this.x = tx * TILE + TILE - this.w;
    this.y = ty * TILE;
  }
  private place(map: TileMap): void {
    this.placed = true;
    const left = map.isSolidKind(map.kindAt(this.tx - 1, this.ty));
    const right = map.isSolidKind(map.kindAt(this.tx + 1, this.ty));
    this.wall = right || !left ? 1 : -1;
    this.x = this.wall > 0 ? this.tx * TILE + TILE - this.w : this.tx * TILE;
  }
  update(world: World): void {
    if (!this.placed) this.place(world.map);
  }
  /** Only a shot coming back off the wall, moving away from it, lifts the latch; anything else passes by. */
  hit(world: World, kind: string, _damage: number, _fromX: number, source?: { rebounded?: boolean; vx?: number }): boolean {
    if (this.open || (kind !== 'pebble' && kind !== 'silver')) return false;
    const away = source?.vx !== undefined && Math.sign(source.vx) === -this.wall;
    if (!source?.rebounded || !away) return false;
    this.lift(world);
    return true;
  }
  lift(world: World): void {
    if (this.open) return;
    this.open = true;
    this.hostile = false;
    audio.play('latch');
    world.camera.shake(2, 0.3);
    const map = world.map;
    for (let ty = this.ty - LATCH_REACH; ty <= this.ty + LATCH_REACH; ty++)
      for (let tx = this.tx - LATCH_REACH; tx <= this.tx + LATCH_REACH; tx++)
        if (map.kindAt(tx, ty) === 'gate') {
          map.setTile(tx, ty, 0);
          world.particles.burst(tx * TILE + 8, ty * TILE + 8, 'lightGrey', 5, 60);
        }
  }
  draw(r: Renderer, cx: number, cy: number): void {
    r.sprite(this.open ? LATCH_OPEN : LATCH, LATCH_PAL, this.x - cx, this.y - cy, this.wall < 0);
  }
}

/* ------------------------------------------------------------------ */
/* Keepsakes                                                           */
/* ------------------------------------------------------------------ */

export class Keepsake implements Entity {
  kind = 'keepsake';
  dead = false;
  w = 12;
  h = 12;
  private t = 0;
  constructor(
    public x: number,
    public y: number,
    public id: string,
  ) {
    this.x += 2;
    this.y += 2;
  }
  update(world: World, dt: number): void {
    this.t += dt;
    if (world.playerIn(this)) {
      this.dead = true;
      audio.play('keepsake');
      for (let i = 0; i < 14; i++) world.particles.sparkle(this.x + rand() * 12, this.y + rand() * 12, 'yellow');
      world.events.onKeepsake?.(this.id);
    }
  }
  draw(r: Renderer, cx: number, cy: number): void {
    const bob = Math.round(Math.sin(this.t * 3) * 1.5);
    r.sprite(KEEPSAKE, KEEPSAKE_PAL, this.x - 2 - cx, this.y - 4 + bob - cy);
  }
}

/* ------------------------------------------------------------------ */
/* Bat curtains (Mo's lingering cloud)                                 */
/* ------------------------------------------------------------------ */

const CURTAIN_GID = 20;

/** One curtain: a connected block of roosting bats. */
export class BatCurtain implements Entity {
  kind = 'curtain';
  dead = false;
  layer = 2;
  /** The cloud that scattered the bats; they come back when it's gone. */
  private opener: StunCloud | null = null;
  /** Which side the player was on when it opened: where they get pushed back to. */
  private entry = -1;
  private t = 0;
  constructor(
    public tiles: [number, number][],
    public x: number,
    public y: number,
    public w: number,
    public h: number,
  ) {}
  get open(): boolean {
    return this.opener !== null;
  }
  update(world: World, dt: number): void {
    this.t += dt;
    const map = world.map;
    if (!this.opener) {
      // only a cloud born this side of the bats' return can part them: no chaining bombs through
      const cloud = world.entities.find((e): e is StunCloud => e instanceof StunCloud && !e.dead && overlaps(e, this));
      if (!cloud) return;
      this.opener = cloud;
      this.entry = world.nearestPlayer(this.x + this.w / 2, this.y + this.h / 2).centerX < this.x + this.w / 2 ? -1 : 1;
      for (const [tx, ty] of this.tiles) map.setTile(tx, ty, 0);
      audio.play('flutter');
      for (let i = 0; i < 12; i++) world.particles.burst(this.x + rand() * this.w, this.y + rand() * this.h, 'violet', 1, 80);
      return;
    }
    if (!this.opener.dead) return;
    // the bats come back
    this.opener = null;
    for (const [tx, ty] of this.tiles) map.setTile(tx, ty, CURTAIN_GID);
    audio.play('flutter');
    for (const p of world.players)
      if (overlaps(p, this)) {
        p.respawn(this.entry < 0 ? this.x - p.w - 1 : this.x + this.w + 1, p.y + p.h);
        p.shove(this.x + this.w / 2, 0.6);
      }
  }
  draw(r: Renderer, cx: number, cy: number): void {
    if (!this.opener) return;
    // scattered: circling just above, waiting to come back
    const n = Math.min(8, this.tiles.length);
    for (let i = 0; i < n; i++) {
      const a = this.t * 3 + (i * Math.PI * 2) / n;
      const bx = this.x + this.w / 2 + Math.cos(a) * (this.w / 2 + 6) - 8;
      const by = this.y - 6 + Math.sin(a * 1.3) * 10 - 8;
      r.sprite(BAT.frames[Math.floor(this.t * 12 + i) % BAT.frames.length], BAT_PAL, bx - cx, by - cy);
    }
  }
}

/** Every bat curtain on the map, one per connected block of curtain tiles. */
export function findCurtains(map: TileMap): BatCurtain[] {
  const seen = new Set<number>();
  const out: BatCurtain[] = [];
  for (let ty = 0; ty < map.height; ty++)
    for (let tx = 0; tx < map.width; tx++) {
      if (map.kindAt(tx, ty) !== 'curtain' || seen.has(ty * map.width + tx)) continue;
      const tiles: [number, number][] = [];
      const stack: [number, number][] = [[tx, ty]];
      seen.add(ty * map.width + tx);
      while (stack.length) {
        const [x, y] = stack.pop()!;
        tiles.push([x, y]);
        for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
          const i = ny * map.width + nx;
          if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height || seen.has(i) || map.kindAt(nx, ny) !== 'curtain') continue;
          seen.add(i);
          stack.push([nx, ny]);
        }
      }
      const xs = tiles.map((t) => t[0]);
      const ys = tiles.map((t) => t[1]);
      const x0 = Math.min(...xs);
      const y0 = Math.min(...ys);
      out.push(new BatCurtain(tiles, x0 * TILE, y0 * TILE, (Math.max(...xs) - x0 + 1) * TILE, (Math.max(...ys) - y0 + 1) * TILE));
    }
  return out;
}
