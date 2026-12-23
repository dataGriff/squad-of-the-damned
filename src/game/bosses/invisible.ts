/**
 * Night 6: the Invisible Man (#80). You never see him, only his footprints,
 * the cases he picks up and the `!` when he winds up. Mo's garlic flour coats
 * him: while floured (and once his page is found) anything hurts him. One hit
 * and he runs for the lobby fountain to wash it off.
 *
 * Phase 1 prowls and throws a case. Phase 2 (below two-thirds) is faster,
 * throws two and lunges. Phase 3 (below a third, #76): two trails of
 * footprints with nobody in them wander the lobby with him; flour shows which
 * ones are empty.
 */
import { audio } from '../../engine/audio';
import { rand } from '../../engine/random';
import { TILE } from '../../engine/constants';
import type { Renderer } from '../../engine/render';
import type { Sprite } from '../../engine/sprites';
import { INVISIBLE, INVISIBLE_PAL, SUITCASE_PAL, THROWN_CASE } from '../art/monsters';
import type { Weakness } from '../manual';
import type { World } from '../world';
import { Decoy, Footprints, Fountain, ThrownCase } from '../hotel';
import { Boss } from './base';
import type { BossPhase, BossState } from './machine';

type Ctx = InvisibleMan;

export class InvisibleMan extends Boss {
  id = 'invisible';
  name = 'THE INVISIBLE MAN';
  weakness: Weakness = 'flour';
  /** Seconds of flour left on him; he shows while it's on. */
  floured = 0;
  /** He's been hit and is on his way to wash. */
  needsWash = false;
  prints = new Footprints();
  world: World | null = null;
  static FLOUR = 6;
  static WASH = 1.2;
  constructor(x: number, y: number) {
    super(x, y - 26, 18, 28, INVISIBLE, INVISIBLE_PAL, 32, 32);
    const prowl = (speed: number, next: () => string): BossState<Ctx> => ({
      enter: (c) => c.anim.play('walk'),
      update(c, m, dt) {
        c.facePlayer(c.world!);
        c.walk(c.world!, dt, c.dir * speed);
        if (m.stateTime > 1.4) return next();
      },
    });
    const toss = (n: number): BossState<Ctx> => ({
      telegraph: 0.6,
      enter(c) {
        c.facePlayer(c.world!);
        c.anim.play('idle');
      },
      update(c, m, dt) {
        c.walk(c.world!, dt, 0);
        const t = m.current.telegraph ?? 0.6;
        if (!m.telegraphing && m.stateTime < t + dt * 1.5) c.throwCases(n);
        if (m.stateTime > t + 0.5) return 'prowl';
      },
    });
    const lunge: BossState<Ctx> = {
      telegraph: 0.5,
      enter(c) {
        c.facePlayer(c.world!);
        c.anim.play('idle');
      },
      update(c, m, dt) {
        c.walk(c.world!, dt, m.telegraphing ? 0 : c.dir * 190);
        if (!m.telegraphing && c.body.hitWall) return 'prowl';
        if (m.stateTime > 1.1) return 'prowl';
      },
    };
    const wash: BossState<Ctx> = {
      enter: (c) => c.anim.play('walk'),
      update(c, m, dt) {
        const f = c.fountain;
        const target = f ? f.centerX : c.centerX;
        const dx = target - c.centerX;
        if (Math.abs(dx) > 4 && m.stateTime < 4) {
          c.dir = Math.sign(dx);
          c.walk(c.world!, dt, c.dir * 120);
          c.washT = 0;
          return;
        }
        c.walk(c.world!, dt, 0);
        c.anim.play('wash');
        c.washT += dt;
        if (rand() < 0.4) f?.splash(c.world!);
        if (c.washT >= InvisibleMan.WASH) {
          c.floured = 0;
          c.needsWash = false;
          audio.play('splash');
          return 'prowl';
        }
      },
    };
    const phases: BossPhase<Ctx>[] = [
      { name: 'prowling', until: 2 / 3, initial: 'prowl', states: { prowl: prowl(40, () => 'throw'), throw: toss(1), wash } },
      { name: 'restless', until: 1 / 3, initial: 'prowl', states: { prowl: prowl(60, () => (rand() < 0.5 ? 'throw' : 'lunge')), throw: toss(2), lunge, wash } },
      {
        name: 'decoys',
        until: 0,
        initial: 'prowl',
        onEnter: (c) => c.spawnDecoys(),
        // new in phase three: he stacks three cases and hurls them in a fan
        states: { prowl: prowl(70, () => (rand() < 0.4 ? 'volley' : rand() < 0.5 ? 'throw' : 'lunge')), throw: toss(2), volley: { ...toss(3), telegraph: 0.9 }, lunge, wash },
      },
    ];
    this.init(phases, 6);
    this.windups = { throw: ['attack', 'attack'], volley: ['attack', 'attack'], lunge: ['coil', 'walk'] };
    this.defeatLength = 2.4;
  }
  washT = 0;

  get fountain(): Fountain | undefined {
    return this.world?.find<Fountain>('fountain');
  }
  get visible(): boolean {
    return this.floured > 0 || this.defeatTime >= 0;
  }

  /** Lob `n` cases at the nearest player. */
  throwCases(n: number): void {
    const w = this.world!;
    const p = w.nearestPlayer(this.centerX, this.centerY);
    const dx = p.centerX - this.centerX;
    for (let i = 0; i < n; i++) {
      const vx = Math.max(-160, Math.min(160, dx * 1.1)) + (i - (n - 1) / 2) * 50;
      w.add(new ThrownCase(this.centerX, this.body.y - 4, vx, -230));
    }
    audio.play('lob');
  }

  /** Phase three: two empty trails to tell him apart from. */
  spawnDecoys(): void {
    const w = this.world;
    if (!w) return;
    const feet = this.body.y + this.body.h;
    for (const fx of [0.25, 0.75]) w.add(new Decoy(this.arenaX + this.arenaW * fx, feet, this.arenaX + TILE, this.arenaX + this.arenaW - TILE));
    audio.play('roar');
  }

  /** Flour on: he shows up, and the machine opens a window (with the page) until he washes. */
  flour(world: World): void {
    this.floured = InvisibleMan.FLOUR;
    world.particles.burst(this.centerX, this.centerY, 'white', 12, 60);
    audio.play('bomb');
  }

  hit(world: World, kind: Weakness | 'melee' | 'pebble', damage: number, fromX: number): boolean {
    if (this.dead || this.defeatTime >= 0 || this.introTime > 0) return false;
    if (kind === 'garlic' && !this.visible) {
      this.flour(world);
      return true;
    }
    // shots pass straight through what isn't there
    if (!this.visible) return false;
    if (this.needsWash) return false; // already running for the fountain
    const landed = super.hit(world, kind, damage, fromX);
    if (landed && this.defeatTime < 0) {
      this.needsWash = true;
      this.machine.stunTime = 0;
    }
    return landed;
  }

  update(world: World, dt: number): void {
    this.world = world;
    this.prints.update(dt);
    if (this.floured > 0 && !this.needsWash) this.floured -= dt;
    this.machine.forcedVulnerable = this.floured > 0 && !this.needsWash && world.hasPage(this.id);
    if (this.needsWash && this.machine.state !== 'wash' && this.defeatTime < 0) this.machine.transition('wash');
    super.update(world, dt);
    const b = this.body;
    this.prints.step(this.centerX, b.y + b.h, this.dir, b.onGround && Math.abs(b.vx) > 1);
    if (this.defeatTime >= 0) for (const d of world.all<Decoy>('decoy')) d.dead = true;
  }

  protected defeatSprite(t: number): Sprite | null | undefined {
    const a = this.anim.anims;
    if (t < 0.3) return a.hit.frames[0];
    return a.collapse.frames[Math.min(a.collapse.frames.length - 1, Math.floor((t - 0.3) * 3))];
  }

  draw(r: Renderer, cx: number, cy: number, alpha: number): void {
    this.prints.draw(r, cx, cy);
    const b = this.body;
    // flour falling off: he flickers out over the last second
    if (this.visible && !(this.floured > 0 && this.floured < 1 && !this.needsWash && this.defeatTime < 0 && Math.floor(this.floured * 12) % 2)) return super.draw(r, cx, cy, alpha);
    const x = b.px + (b.x - b.px) * alpha - cx + b.w / 2;
    const y = b.py + (b.y - b.py) * alpha - cy;
    // the case he's about to throw, lifted into the air by nobody
    if ((this.machine.state === 'throw' || this.machine.state === 'volley') && this.machine.telegraphing) {
      const lift = Math.round(this.machine.stateTime * 8);
      for (let i = 0; i < (this.machine.state === 'volley' ? 3 : 1); i++) r.sprite(THROWN_CASE, SUITCASE_PAL, x - 5 + this.dir * 6, y - 6 - lift - i * 8, this.dir > 0);
    }
    if (this.machine.stunTime > 0) r.marker('* * *', x - 20, y - 10, 'good');
    else if (this.machine.telegraphing) r.marker('!', x - 4, y - 10, 'accent');
  }
}
