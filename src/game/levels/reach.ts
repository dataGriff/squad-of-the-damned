/**
 * Level reachability (#71): a search over the tiles a kid can stand on, so a
 * level that can't be finished fails a test instead of a playtest.
 *
 * It is deliberately conservative: jump heights and distances are rounded
 * down from the real physics (Casey and Mo rise 2.6 tiles and clear about
 * 3.6 across, Bruno 2.3 and 2.9, Pip 2 and 3.3, or about 4 high with the
 * double jump), so anything it calls reachable really is. It assumes the
 * squad can swap wherever the new kid fits, that Bruno breaks any cracked
 * wall he reaches, and that crates are steps (Bruno can push them there).
 * Moving parts (crumbling floors, rising water, currents) are treated as
 * their steady state: crumbling floors and phantom platforms hold, water is
 * walkable, so timing is the player's job and the test's blind spot.
 *
 * Upgrade gates (#74) are shut unless the search is given the upgrade: with
 * the ground pound Bruno drops through cracked floors, with the ricochet the
 * latched gates are open, with the lingering cloud the bat curtains part, and
 * with the wall jump Pip climbs any wall he can cling to.
 */
import type { TileMap } from '../../engine/tilemap';
import { KID_ORDER, KIDS, type KidId } from '../squad';

interface Jump {
  /** Tiles the kid can rise. */
  rise: number;
  /** Tiles across at the same height. */
  across: number;
}

export const JUMP: Record<KidId, Jump> = {
  sling: { rise: 2, across: 3 },
  garlic: { rise: 2, across: 3 },
  big: { rise: 2, across: 2 },
  little: { rise: 3, across: 4 }, // with the double jump: about 54px measured
};

/** Body height in tiles standing up; every kid can crouch to one tile. */
const TALL: Record<KidId, number> = { sling: 2, garlic: 2, big: 2, little: 1 };

export interface ReachResult {
  /** Cells (`x,y` of the kid's feet) some kid can stand in. */
  reached: Set<string>;
  /** Which kid can stand there (any one). */
  can(x: number, y: number): boolean;
}

export function reachability(map: TileMap, kids: KidId[] = [...KID_ORDER], upgrades: string[] = []): ReachResult {
  const has = (u: string) => upgrades.includes(u);
  const W = map.width;
  const H = map.height;
  // off the sides is wall, above is sky, below the bottom row is a pit
  const kind = (x: number, y: number) => (x < 0 || x >= W ? 'solid' : y < 0 || y >= H ? 'empty' : map.kindAt(x, y));
  const crate = new Set(map.objectsOfType('crate').map((o) => `${Math.floor((o.x + 8) / 16)},${Math.floor((o.y + o.h - 1) / 16)}`));
  const isCrate = (x: number, y: number) => crate.has(`${x},${y}`);

  /** Can this kid's body occupy the cell? */
  const free = (x: number, y: number, k: KidId) => {
    const t = kind(x, y);
    if (isCrate(x, y)) return false;
    if (t === 'solid' || t === 'crumble' || t === 'brittle') return false;
    if (t === 'vent') return KIDS[k].small;
    if (t === 'gate') return has('ricochet');
    if (t === 'curtain') return has('linger');
    return true; // empty, oneway platform, ladder, water, deco, spike (a hazard, but passable in the air), cracked (Bruno breaks it)
  };
  /** Something to stand on below (x, y). */
  const support = (x: number, y: number) => {
    const t = kind(x, y + 1);
    return t === 'solid' || t === 'oneway' || t === 'crumble' || t === 'phantom' || t === 'cracked' || t === 'vent' || t === 'brittle' || t === 'gate' || t === 'curtain' || isCrate(x, y + 1) || (t === 'ladder' && kind(x, y) !== 'ladder');
  };
  const ladder = (x: number, y: number) => kind(x, y) === 'ladder';
  /** Room to stand (or crouch) with feet in (x, y). */
  const fits = (x: number, y: number, k: KidId) => free(x, y, k) && kind(x, y) !== 'spike';
  const headroom = (x: number, y: number, k: KidId) => {
    let n = 0;
    while (n < 6 && free(x, y - n, k)) n++;
    return n;
  };
  const standable = (x: number, y: number, k: KidId) => fits(x, y, k) && (support(x, y) || ladder(x, y));

  const key = (x: number, y: number, k: KidId) => `${x},${y},${k}`;
  const seen = new Set<string>();
  const reached = new Set<string>();
  const queue: [number, number, KidId][] = [];
  const push = (x: number, y: number, k: KidId) => {
    const id = key(x, y, k);
    if (seen.has(id)) return;
    seen.add(id);
    reached.add(`${x},${y}`);
    queue.push([x, y, k]);
  };

  /** Fall from (x, y) until standing; null into a pit or onto spikes. */
  const land = (x: number, y: number, k: KidId): number | null => {
    for (let yy = y; yy < H; yy++) {
      if (!free(x, yy, k)) return null;
      if (kind(x, yy) === 'spike') return null;
      if (standable(x, yy, k)) return yy;
    }
    return null;
  };

  /** Is the straight path from (x0, top) to (x1, top) clear for a one-tile-high body (the arc's apex row)? */
  const rowClear = (x0: number, x1: number, y: number, k: KidId) => {
    const s = Math.sign(x1 - x0);
    for (let x = x0; x !== x1 + s; x += s || 1) {
      if (!free(x, y, k)) return false;
      if (s === 0) break;
    }
    return true;
  };

  const start = map.objectsOfType('player')[0];
  if (!start) throw new Error('level has no player start');
  const sx = Math.floor((start.x + 8) / 16);
  const sy = land(sx, Math.floor((start.y + start.h - 1) / 16), kids[0]) ?? Math.floor((start.y + start.h - 1) / 16);
  for (const k of kids) if (fits(sx, sy, k)) push(sx, sy, k);

  while (queue.length) {
    const [x, y, k] = queue.shift()!;
    // swap to another kid who fits here
    for (const k2 of kids) if (k2 !== k && standable(x, y, k2)) push(x, y, k2);
    // walk, or walk off an edge and fall (drifting up to a tile)
    for (const dx of [-1, 1]) {
      const nx = x + dx;
      if (!fits(nx, y, k)) continue;
      if (standable(nx, y, k)) push(nx, y, k);
      else
        for (const drift of [0, dx]) {
          const ly = land(nx + drift, y + 1, k);
          if (ly !== null && (drift === 0 || free(nx + drift, y, k))) push(nx + drift, ly, k);
        }
    }
    // ladders: climb up and down
    for (const dy of [-1, 1]) if ((ladder(x, y) || ladder(x, y + dy)) && fits(x, y + dy, k) && (ladder(x, y + dy) || standable(x, y + dy, k))) push(x, y + dy, k);
    // drop through a platform, or (Bruno, with the ground pound) a cracked floor
    if (kind(x, y + 1) === 'oneway' || kind(x, y + 1) === 'phantom' || (kind(x, y + 1) === 'brittle' && k === 'big' && has('pound'))) {
      const ly = land(x, y + 2, k);
      if (ly !== null) push(x, ly, k);
    }
    // Pip's wall jump: jump up beside a wall and cling to it, then climb it a tile at a time
    if (k === 'little' && has('cling'))
      for (let dy = 1; dy <= JUMP.little.rise; dy++) {
        if (y - dy < 0 || !fits(x, y - dy, k)) break; // not up the map's edge into the sky
        if (!free(x - 1, y - dy, k) || !free(x + 1, y - dy, k)) push(x, y - dy, k);
      }
    // jumps: rise up to `rise` (limited by headroom), then land anywhere within reach
    const j = JUMP[k];
    const room = headroom(x, y, k) - 1; // tiles above the feet cell
    const rise = Math.min(j.rise, room - (TALL[k] - 1) + (TALL[k] === 2 ? 1 : 0));
    if (rise <= 0) continue;
    for (let dy = -rise; dy <= 8; dy++) {
      // dy < 0: landing higher; dy > 0: landing lower
      const reach = dy <= 0 ? j.across - (dy < -1 ? 1 : 0) : j.across + Math.floor(dy / 2);
      for (let dx = -reach; dx <= reach; dx++) {
        if (dx === 0 && dy >= 0) continue;
        const tx = x + dx;
        const ty = y + dy;
        if (!standable(tx, ty, k)) continue;
        const apex = Math.min(y, ty) - 1;
        if (apex < y - rise - 1) continue;
        if (!rowClear(x, tx, Math.max(apex, y - rise), k)) continue;
        // the target column must be open from the apex down to the feet
        let open = true;
        for (let yy = Math.max(apex, y - rise); yy <= ty; yy++) if (!free(tx, yy, k)) open = false;
        if (open) push(tx, ty, k);
      }
    }
  }

  return { reached, can: (x, y) => reached.has(`${x},${y}`) };
}

/** The tile an object stands in (its feet). */
export function objectCell(o: { x: number; y: number; w: number; h: number }): [number, number] {
  return [Math.floor((o.x + o.w / 2) / 16), Math.floor((o.y + o.h - 1) / 16)];
}

/** Objects the player must be able to get to, by type, and whether each is reachable (standing in or next to it). */
export function unreachable(map: TileMap, types: string[] = ['page', 'lamp', 'exit', 'boss'], upgrades: string[] = []): string[] {
  const r = reachability(map, undefined, upgrades);
  const out: string[] = [];
  for (const t of types)
    for (const o of map.objectsOfType(t)) {
      if (t === 'arena') {
        // an arena is reached when a kid can stand anywhere inside it
        const x0 = Math.floor(o.x / 16) + 1;
        const x1 = Math.floor((o.x + o.w) / 16) - 2;
        if (![...r.reached].some((c) => {
          const x = Number(c.split(',')[0]);
          return x >= x0 && x <= x1;
        })) out.push(`arena at tile ${x0}`);
        continue;
      }
      const [x, y] = objectCell(o);
      // collect by touching: the object's own cell, a neighbour, or a jump's height below it
      const near = [-1, 0, 1].some((dx) => [0, 1, 2, -1].some((dy) => r.can(x + dx, y + dy)));
      if (!near) out.push(`${t} at tile ${x},${y}`);
    }
  return out;
}
