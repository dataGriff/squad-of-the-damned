/**
 * The World: everything a night scene simulates. Entities are plain objects
 * with update/draw; the world owns the map, camera, particles, squad and the
 * event hooks the scene listens to.
 */
import type { Camera } from '../engine/camera';
import type { InputState } from '../engine/input';
import type { Particles } from '../engine/particles';
import type { Renderer } from '../engine/render';
import type { TileMap } from '../engine/tilemap';
import type { SaveStore } from '../engine/save';
import type { KidId, Squad } from './squad';
import type { Weakness } from './manual';
import type { Colour } from './design/tokens';

export interface Entity {
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
  dead: boolean;
  /** Draw order; higher is drawn later. */
  layer?: number;
  update(world: World, dt: number): void;
  draw(r: Renderer, camX: number, camY: number, alpha: number): void;
}

export interface Damageable extends Entity {
  /** Returns true if the hit landed (did damage or triggered the object). */
  hit(world: World, kind: Weakness | 'melee' | 'pebble', damage: number, fromX: number, source?: { rebounded?: boolean; vx?: number }): boolean;
  stun?(seconds: number): void;
  /** Targetable right now (hidden hands and spent props set this false). */
  hostile: boolean;
}

export function isDamageable(e: Entity): e is Damageable {
  return typeof (e as Damageable).hit === 'function';
}

export interface WorldEvents {
  onPlayerDeath(): void;
  onLevelComplete(): void;
  onBossDefeated(id: string): void;
  onPage(id: string): void;
  onCheckpoint(index: number): void;
  onSeal(count: number, total: number): void;
  /** A keepsake behind an upgrade gate was picked up (#74). */
  onKeepsake?(id: string): void;
  /** A monster card found (#75). */
  onCard?(id: string): void;
  /** A hit sparked off a boss (#79): with `pageMissing` when its manual page is the reason. */
  onBossShrug?(id: string, name: string, pageMissing: boolean): void;
}

export interface Player extends Entity {
  facing: number;
  vx: number;
  vy: number;
  onGround: boolean;
  invuln: number;
  hurt(world: World, fromX: number, dmg?: number): boolean;
  /** Knock back without damage (sprinklers, #71). */
  shove(fromX: number, strength?: number): void;
  /** Extra horizontal speed for the next physics step only (currents, #71). */
  push: number;
  /** Bound by the Mummy's bandages (#76): no moving or jumping, but the swap button still works. */
  pinned: boolean;
  respawn(x: number, y: number): void;
  readonly centerX: number;
  readonly centerY: number;
  readonly crouching: boolean;
  /** The kid this player is wearing. */
  readonly kidId: KidId;
  /** Player two in co-op (#77). */
  readonly p2: boolean;
}

export class World {
  entities: Entity[] = [];
  time = 0;
  /** Set during the freeze-frame on swap/hit: entities skip updates. */
  freeze = 0;
  flash = 0;
  flashColour: Colour = 'white';
  waterLevel: number | null = null;
  /** Seconds of lightning light left: phantom platforms (#71) and ghosts (#73) show while it lasts. */
  lightning = 0;
  nightId: string;
  player!: Player;
  /** The second player in co-op (#77), or null. */
  player2: Player | null = null;
  /** Everyone in play: player one first. */
  get players(): Player[] {
    return this.player2 ? [this.player, this.player2] : [this.player];
  }
  /** The first player overlapping a rect, if any (for hazards and pickups). */
  playerIn(r: { x: number; y: number; w: number; h: number }): Player | null {
    for (const p of this.players) if (!p.dead && p.x < r.x + r.w && p.x + p.w > r.x && p.y < r.y + r.h && p.y + p.h > r.y) return p;
    return null;
  }
  /** The player nearest a point (for anything that chases or faces someone). */
  nearestPlayer(x: number, y = 0): Player {
    let best = this.player;
    let d = Infinity;
    for (const p of this.players) {
      if (p.dead) continue;
      const dd = Math.abs(p.centerX - x) + Math.abs(p.centerY - y) * 0.5;
      if (dd < d) {
        d = dd;
        best = p;
      }
    }
    return best;
  }
  bossActive: string | null = null;
  readonly events: WorldEvents;

  constructor(
    public map: TileMap,
    public camera: Camera,
    public particles: Particles,
    public squad: Squad,
    public save: SaveStore,
    public input: InputState,
    events: WorldEvents,
    nightId: string,
  ) {
    this.events = events;
    this.nightId = nightId;
  }

  add<T extends Entity>(e: T): T {
    this.entities.push(e);
    return e;
  }

  hasPage(id: string): boolean {
    return this.save.hasPage(id);
  }

  find<T extends Entity>(kind: string): T | undefined {
    return this.entities.find((e) => e.kind === kind && !e.dead) as T | undefined;
  }
  all<T extends Entity>(kind: string): T[] {
    return this.entities.filter((e) => e.kind === kind && !e.dead) as T[];
  }

  freezeFrame(ticks: number, flash?: Colour): void {
    this.freeze = Math.max(this.freeze, ticks);
    if (flash) {
      this.flash = 3;
      this.flashColour = flash;
    }
  }

  /** How fast enemies move relative to everything else (#82). */
  enemyPace = 1;

  update(dt: number): void {
    this.time += dt;
    if (this.freeze > 0) {
      this.freeze--;
      this.flash = Math.max(0, this.flash - 1);
      return;
    }
    this.flash = Math.max(0, this.flash - 1);
    // midnight mode (#82): enemies run on a faster clock than everything else
    for (const e of this.entities) if (!e.dead) e.update(this, e.kind === 'enemy' ? dt * this.enemyPace : dt);
    this.entities = this.entities.filter((e) => !e.dead);
    this.particles.update(dt);
  }

  /** Damageables overlapping a rect. */
  hittables(x: number, y: number, w: number, h: number): Damageable[] {
    const out: Damageable[] = [];
    for (const e of this.entities) {
      if (e.dead || !isDamageable(e) || !e.hostile) continue;
      if (x < e.x + e.w && x + w > e.x && y < e.y + e.h && y + h > e.y) out.push(e);
    }
    return out;
  }
}
