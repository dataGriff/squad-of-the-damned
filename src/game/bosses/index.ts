/** The five bosses (#23–#27), each three phases of states on the framework; the third (#76) changes the fight. */
import { InvisibleMan } from './invisible';
import { overlaps } from '../../engine/physics';
import type { Renderer } from '../../engine/render';
import { audio } from '../../engine/audio';
import { SCREEN_W, TILE } from '../../engine/constants';
import { write } from '../design/type';
import { GIANT, GIANT_PAL, GILL, GILL_PAL, MUMMY, MUMMY_PAL, VAMPIRE, VAMPIRE_PAL, WOLFMAN, WOLF_PAL } from '../art/monsters';
import { BANDAGE, BANDAGE_PAL } from '../art/items';
import { Boss } from './base';
import type { BossPhase } from './machine';
import type { World } from '../world';
import type { Weakness } from '../manual';
import { Bat } from '../enemies/fodder';
import { BatBurst } from '../effects';
import type { Sprite } from '../../engine/sprites';
import { Boulder, Bubble } from '../projectiles';
import type { Lantern, Sluice, Valve } from '../objects';
import { rand } from '../../engine/random';
import { Candle, drawDarkness, Geyser, Gravestone, ThrownStone, Winch } from './arena';

/* ------------------------------------------------------------------ */
/* Night 1: the Vampire Count (#23)                                     */
/* ------------------------------------------------------------------ */
export class VampireCount extends Boss {
  id = 'vampire';
  name = 'THE COUNT';
  weakness: Weakness = 'garlic';
  private bats: Bat[] = [];
  private hover = 0;
  private targetX = 0;
  /** Phase three (#76): the candles he blows out, and whether the arena is dark. */
  candles: Candle[] = [];
  dark = false;
  private swoops = 0;
  constructor(x: number, y: number) {
    super(x, y - 32, 16, 30, VAMPIRE, VAMPIRE_PAL, 24, 32);
    this.body.ghost = true;
    const self = this;
    const common = {
      stunned: {
        vulnerable: true,
        enter() {
          self.anim.play('stun');
        },
        update(_c: VampireCount, m: { stateTime: number }) {
          self.body.vx = self.body.vy = 0;
          if (m.stateTime > 2.5) return 'float';
        },
      },
    };
    // in the dark he drifts after you, just above head height
    const stalk: BossPhase<VampireCount>['states'][string] = {
      enter() {
        self.anim.play('idle');
      },
      update(c, m, dt) {
        c.hover += dt;
        c.facePlayer(c.world!);
        const p = c.world!.player;
        c.body.vx = Math.sign(p.centerX - c.centerX) * 30;
        c.body.vy = (p.centerY - 36 - c.centerY) * 1.2 + Math.sin(c.hover * 3) * 15;
        c.move(dt);
        if (m.stateTime > 2) return 'swoop';
      },
    };
    const phases: BossPhase<VampireCount>[] = [
      {
        name: 'cape',
        until: 2 / 3,
        initial: 'float',
        states: {
          float: {
            enter() {
              self.anim.play('idle');
              self.hover = 0;
            },
            update(c, m, dt) {
              c.hover += dt;
              c.facePlayer(c.world!);
              const b = c.body;
              b.vx = (c.targetX - b.x) * 2;
              b.vy = Math.sin(c.hover * 3) * 20;
              c.move(dt);
              if (m.stateTime > 1.8) return 'swoop';
            },
          },
          swoop: {
            telegraph: 0.6,
            enter() {
              self.anim.play('cape');
              self.facePlayer(self.world!);
            },
            update(c, m, dt) {
              const b = c.body;
              if (m.telegraphing) {
                b.vx = 0;
                b.vy = -10;
              } else {
                b.vx = c.dir * 170;
                b.vy = (c.world!.player.centerY - c.centerY) * 2;
              }
              c.move(dt);
              if (!m.telegraphing && (b.x <= c.arenaX + 4 || b.x + b.w >= c.arenaX + c.arenaW - 4)) {
                c.targetX = c.arenaX + 40 + rand() * (c.arenaW - 80);
                return 'float';
              }
            },
          },
          ...common,
        },
      },
      {
        name: 'bats',
        until: 1 / 3,
        initial: 'scatter',
        onEnter() {
          self.anim.play('cape');
        },
        states: {
          scatter: {
            enter() {
              // bat form: become a swarm, invulnerable
              self.hostile = false;
              const w = self.world!;
              self.bats = [];
              for (let i = 0; i < 4; i++) {
                const bat = new Bat(self.body.x, self.body.y + i * 6);
                bat.opts.contactDamage = 1;
                self.bats.push(w.add(bat));
              }
            },
            update(c, m) {
              // follow the swarm's centre; reform after a while or when all bats die
              const alive = c.bats.filter((b) => !b.dead);
              if (alive.length) {
                c.body.x = alive.reduce((s, b) => s + b.x, 0) / alive.length;
                c.body.y = alive.reduce((s, b) => s + b.y, 0) / alive.length;
              }
              if (m.stateTime > 4 || alive.length === 0) return 'reform';
            },
            exit() {
              for (const b of self.bats) b.dead = true;
              self.hostile = true;
            },
          },
          reform: {
            telegraph: 0.5,
            enter() {
              self.anim.play('idle');
            },
            update(c, m) {
              if (!m.telegraphing) {
                c.targetX = c.body.x;
                return 'float';
              }
            },
          },
          float: {
            enter() {
              self.anim.play('idle');
            },
            update(c, m, dt) {
              c.hover += dt;
              c.facePlayer(c.world!);
              c.body.vx = (c.targetX - c.body.x) * 2;
              c.body.vy = Math.sin(c.hover * 4) * 25;
              c.move(dt);
              if (m.stateTime > 1.2) return 'swoop';
            },
          },
          swoop: {
            telegraph: 0.4,
            enter() {
              self.anim.play('cape');
              self.facePlayer(self.world!);
            },
            update(c, m, dt) {
              const b = c.body;
              if (m.telegraphing) b.vx = b.vy = 0;
              else {
                b.vx = c.dir * 200;
                b.vy = (c.world!.player.centerY - c.centerY) * 2.5;
              }
              c.move(dt);
              if (!m.telegraphing && (b.x <= c.arenaX + 4 || b.x + b.w >= c.arenaX + c.arenaW - 4)) {
                c.targetX = c.arenaX + 40 + rand() * (c.arenaW - 80);
                return m.history.filter((h) => h === 'swoop').length % 3 === 0 ? 'scatter' : 'float';
              }
            },
          },
          ...common,
        },
      },
      {
        // #76: he blows the candles out. Casey relights them; he can only be hurt in their light.
        name: 'candles',
        until: 0,
        initial: 'snuff',
        onEnter() {
          self.placeCandles();
        },
        states: {
          snuff: {
            telegraph: 0.9,
            enter() {
              self.anim.play('raise');
            },
            update(c, m, dt) {
              c.body.vx = c.body.vy = 0;
              c.move(dt);
              if (m.telegraphing) return;
              c.snuffAll();
              return 'stalk';
            },
          },
          stalk: stalk,
          float: stalk, // where a stun ends
          swoop: {
            telegraph: 0.45,
            enter() {
              self.anim.play('cape');
              self.facePlayer(self.world!);
            },
            update(c, m, dt) {
              const b = c.body;
              if (m.telegraphing) b.vx = b.vy = 0;
              else {
                b.vx = c.dir * 190;
                b.vy = (c.world!.player.centerY - c.centerY) * 2.5;
              }
              c.move(dt);
              if (!m.telegraphing && (b.x <= c.arenaX + 4 || b.x + b.w >= c.arenaX + c.arenaW - 4)) {
                c.swoops++;
                // once enough candles are lit again, he blows them out again
                return c.candles.filter((k) => k.lit).length >= 2 && c.swoops % 2 === 0 ? 'snuff' : 'stalk';
              }
            },
          },
          stunned: common.stunned,
        },
      },
    ];
    this.init(phases, 9);
    this.targetX = x;
    this.windups = { swoop: ['raise', 'cape'], reform: ['raise', 'idle'], snuff: ['raise', 'cape'] };
  }
  /** Defeat: he bursts into a cloud of bats that flee into the night (and the lights come back). */
  protected onDefeatStart(world: World): void {
    world.add(new BatBurst(this.centerX, this.centerY, 12));
    audio.play('howl');
    this.dark = false;
    for (const k of this.candles) k.lit = true;
  }
  /** Three candlesticks: one on each low balcony and one on the floor between them. */
  placeCandles(): void {
    const w = this.world;
    if (!w || this.candles.length) return;
    const top = this.arenaTop;
    for (const [col, row] of [[4, 9], [12, 9], [8, 13]]) this.candles.push(w.add(new Candle(this.arenaX + col * TILE + 4, top + row * TILE - 14)));
  }
  /** One breath: every candle goes out, and you're blown back. */
  snuffAll(): void {
    const w = this.world!;
    for (const k of this.candles) k.snuff(w);
    this.dark = true;
    for (const p of w.players) p.shove(this.centerX, 1.5);
    w.camera.shake(2, 0.3);
    audio.play('gust');
  }
  /** Is he standing in candlelight? */
  inLight(): boolean {
    return this.candles.some((k) => k.lights(this.centerX, this.centerY, 8));
  }
  hit(world: World, kind: Weakness | 'melee' | 'pebble', damage: number, fromX: number): boolean {
    if (this.dark && this.defeatTime < 0 && !this.inLight()) {
      // in the dark there is nothing to hit
      world.particles.burst(fromX < this.centerX ? this.body.x : this.body.x + this.body.w, this.centerY, 'darkGrey', 2, 30);
      audio.play('tick');
      return false;
    }
    return super.hit(world, kind, damage, fromX);
  }
  draw(r: Renderer, cx: number, cy: number, alpha: number): void {
    if (this.dark && this.defeatTime < 0) {
      const p = this.world!.player;
      const holes = this.candles.filter((k) => k.lit).map((k) => ({ x: k.lightX, y: k.lightY, r: Candle.LIGHT }));
      holes.push({ x: p.centerX, y: p.centerY, r: 18 });
      drawDarkness(r, holes, cx, cy);
      if (!this.inLight() && this.machine.state !== 'stunned') {
        // only his eyes
        const b = this.body;
        const x = Math.round(b.px + (b.x - b.px) * alpha - cx + b.w / 2);
        const y = Math.round(b.py + (b.y - b.py) * alpha - cy + 7);
        r.rect(x - 3, y, 2, 1, 'brightRed');
        r.rect(x + 1, y, 2, 1, 'brightRed');
        return;
      }
    }
    super.draw(r, cx, cy, alpha);
  }
  protected defeatSprite(t: number): Sprite | null | undefined {
    return t < 0.3 ? this.anim.anims.stun.frames[0] : null;
  }
  world: World | null = null;
  move(dt: number): void {
    const b = this.body;
    b.px = b.x;
    b.py = b.y;
    b.x = Math.max(this.arenaX + 2, Math.min(this.arenaX + this.arenaW - b.w - 2, b.x + b.vx * dt));
    b.y = Math.max(this.arenaTop + 24, Math.min(this.arenaTop + 180, b.y + b.vy * dt));
  }
  arenaTop = 0;
  update(world: World, dt: number): void {
    this.world = world;
    super.update(world, dt);
  }
  protected onHit(world: World, kind: string): void {
    // Garlic stuns him only once the page is known (#36); while stunned anything hurts.
    if (kind === 'garlic' && world.hasPage(this.id) && this.machine.state !== 'scatter' && this.machine.state !== 'stunned') {
      this.machine.transition('stunned');
      audio.play('stun');
    }
  }
  stun(): void {
    /* handled by onHit so the page gate applies */
  }
  contact(world: World): void {
    if (this.machine.state === 'stunned' || this.machine.state === 'scatter') return;
    super.contact(world);
  }
}

/* ------------------------------------------------------------------ */
/* Night 2: the Stitched Giant (#24) — redemption twist                  */
/* ------------------------------------------------------------------ */
export class StitchedGiant extends Boss {
  id = 'giant';
  name = 'THE STITCHED GIANT';
  weakness: Weakness = 'fire';
  burnTick = 0;
  redeemed = false;
  volley = 0;
  /** Gravestones on the ground (#76). */
  stones(): number {
    return this.world ? this.world.all('crate').filter((c) => c instanceof Gravestone).length : 0;
  }
  constructor(x: number, y: number) {
    super(x, y - 48, 24, 46, GIANT, GIANT_PAL, 32, 52);
    const self = this;
    const walk = (speed: number, throwAfter: number): BossPhase<StitchedGiant>['states'] => ({
      walk: {
        enter() {
          self.anim.play('walk');
        },
        update(c, m, dt) {
          c.facePlayer(c.world!);
          c.walk(c.world!, dt, c.dir * speed);
          if (m.stateTime > throwAfter) return 'throw';
        },
      },
      throw: {
        telegraph: 0.8,
        enter() {
          self.anim.play('throw');
          self.facePlayer(self.world!);
        },
        update(c, m, dt) {
          c.walk(c.world!, dt, 0);
          if (!m.telegraphing) {
            const p = c.world!.player;
            const dx = p.centerX - c.centerX;
            const n = speed > 25 ? 2 : 1;
            for (let i = 0; i < n; i++) c.world!.add(new Boulder(c.centerX + c.dir * 10, c.body.y + 8, dx * 1.1 + (i ? 40 * c.dir : 0), -220 - i * 40));
            audio.play('roar');
            return 'walk';
          }
        },
      },
      burn: {
        vulnerable: true,
        enter() {
          self.anim.play('burn');
        },
        update(c, m, dt) {
          // flails on the spot while alight, then stumbles clear
          c.walk(c.world!, dt, m.stateTime > 1.5 ? -c.dir * 30 : 0);
          if (m.stateTime > 2.2) return 'walk';
        },
      },
    });
    // #76: he tears up gravestones and throws them; where they land they are cover, and Bruno can push them
    const graves: BossPhase<StitchedGiant>['states'] = {
      ...walk(34, 1.5),
      walk: {
        enter() {
          self.anim.play('walk');
        },
        update(c, m, dt) {
          c.facePlayer(c.world!);
          c.walk(c.world!, dt, c.dir * 34);
          if (m.stateTime > 1.5) return c.stones() < 2 ? 'tear' : 'barrage';
        },
      },
      tear: {
        telegraph: 0.9,
        enter() {
          self.anim.play('throw');
          self.facePlayer(self.world!);
        },
        update(c, m, dt) {
          c.walk(c.world!, dt, 0);
          if (m.telegraphing) return;
          const dx = c.world!.player.centerX - c.centerX;
          c.world!.add(new ThrownStone(c.centerX - 8 + c.dir * 8, c.body.y - 6, dx * 0.9, -240));
          audio.play('roar');
          return 'walk';
        },
      },
      barrage: {
        telegraph: 0.7,
        enter() {
          self.anim.play('throw');
          self.facePlayer(self.world!);
          self.volley = 0;
        },
        update(c, m, dt) {
          c.walk(c.world!, dt, 0);
          if (m.telegraphing) return;
          // three low throws in quick succession: get behind a stone
          const due = Math.min(3, Math.floor((m.stateTime - 0.7) / 0.3) + 1);
          while (c.volley < due) {
            const dx = c.world!.player.centerX - c.centerX;
            c.world!.add(new Boulder(c.centerX + c.dir * 10, c.body.y + 8, dx * 1.4, -170));
            audio.play('push');
            c.volley++;
          }
          if (m.stateTime > 0.7 + 1.2) return 'walk';
        },
      },
    };
    this.init(
      [
        { name: 'slow', until: 2 / 3, initial: 'walk', states: walk(20, 2.2) },
        { name: 'angry', until: 1 / 3, initial: 'walk', states: walk(32, 1.4) },
        { name: 'graves', until: 0, initial: 'tear', states: graves },
      ],
      9,
    );
    this.windups = { throw: ['heave', 'throw'], tear: ['heave', 'throw'], barrage: ['heave', 'throw'] };
    this.defeatLength = 2.8;
  }
  /** Defeat: he stops, staggers, and sits down. */
  protected defeatSprite(t: number): Sprite | null | undefined {
    return t < 0.5 ? this.anim.anims.hit.frames[0] : this.anim.anims.sit.frames[0];
  }
  world: World | null = null;
  update(world: World, dt: number): void {
    this.world = world;
    super.update(world, dt);
    if (this.defeatTime >= 0 || this.introTime > 0) return;
    // standing in lantern fire (#24): burns if the page is known
    this.burnTick -= dt;
    for (const l of world.all<Lantern>('lantern')) {
      const f = l.fireRect;
      if (f && overlaps(f, this.body) && this.burnTick <= 0) {
        this.burnTick = 0.5;
        if (this.machine.state !== 'burn' && world.hasPage(this.id)) this.machine.transition('burn');
        this.hit(world, 'fire', 1, f.x);
      }
    }
  }
  /** The twist: he doesn't die. He sits down, and later helps at the portal. */
  defeat(world: World): void {
    super.defeat(world);
    this.redeemed = true;
    world.save.data.giantAlly = true;
    world.save.save();
  }
  draw(r: Renderer, cx: number, cy: number, alpha: number): void {
    super.draw(r, cx, cy, alpha);
    if (this.redeemed && this.defeatTime > 0.8) write(r, 'label', '...HE JUST WANTED A FRIEND.', SCREEN_W / 2, 60, { align: 'center' });
  }
}

/* ------------------------------------------------------------------ */
/* Night 3: the Wolfman (#25): howl summons bats, then the rooftops (#76)  */
/* ------------------------------------------------------------------ */
export class Wolfman extends Boss {
  id = 'wolfman';
  name = 'THE WOLFMAN';
  weakness: Weakness = 'silver';
  lunges = 0;
  /** Phase three (#76): the rooftops he leaps between, the floor, and the leap in progress. */
  ledges: { x: number; top: number }[] = [];
  floorY: number;
  private leap = { fx: 0, fy: 0, tx: 0, ty: 0, u: 0, time: 0.7 };
  constructor(x: number, y: number) {
    super(x, y - 30, 22, 28, WOLFMAN, WOLF_PAL, 32, 26);
    this.floorY = y;
    const self = this;
    const mk = (lungeSpeed: number, paceTime: number, howls: boolean): BossPhase<Wolfman>['states'] => ({
      pace: {
        enter() {
          self.anim.play('idle');
        },
        update(c, m, dt) {
          c.facePlayer(c.world!);
          const far = Math.abs(c.world!.player.centerX - c.centerX) > 70;
          c.walk(c.world!, dt, far ? c.dir * 45 : -c.dir * 30);
          if (m.stateTime > paceTime) {
            if (howls && c.lunges >= 2) {
              c.lunges = 0;
              return 'howl';
            }
            return 'lunge';
          }
        },
      },
      lunge: {
        telegraph: 0.55,
        enter() {
          self.lunges++;
          self.facePlayer(self.world!);
        },
        update(c, m, dt) {
          if (m.telegraphing) {
            c.walk(c.world!, dt, 0);
            return;
          }
          c.walk(c.world!, dt, c.dir * lungeSpeed);
          if (m.stateTime > 0.55 + 0.45 || c.body.hitWall) return 'recover';
        },
      },
      recover: {
        vulnerable: true,
        enter() {
          self.anim.play('stun');
        },
        update(c, m, dt) {
          c.walk(c.world!, dt, 0);
          if (m.stateTime > 1.2) return 'pace';
        },
      },
      howl: {
        telegraph: 0.7,
        enter() {
          self.anim.play('howl');
          audio.play('howl');
        },
        update(c, m, dt) {
          c.walk(c.world!, dt, 0);
          if (!m.telegraphing) {
            const w = c.world!;
            for (let i = 0; i < 2; i++) w.add(new Bat(c.arenaX + 40 + i * (c.arenaW - 96), c.body.y - 40));
            w.camera.shake(3, 0.3);
            return 'pace';
          }
        },
      },
    });
    // #76: the moon breaks through and he takes to the rooftops. He pounces on anyone below; follow him
    // up (Pip's double jump) and he bounds to the other roof and lands winded, open to silver.
    const roofs: BossPhase<Wolfman>['states'] = {
      moon: {
        telegraph: 0.8,
        enter() {
          self.anim.play('howl');
          audio.play('howl');
          self.findLedges();
          self.world?.freezeFrame(8, self.world.save.data.options.reducedFlash ? undefined : 'moon');
        },
        update(c, m, dt) {
          c.walk(c.world!, dt, 0);
          if (!m.telegraphing) return 'climb';
        },
      },
      climb: {
        telegraph: 0.45,
        enter() {
          const l = self.nearestLedge(self.centerX);
          self.startLeap(l.x, l.top);
        },
        update(c, m, dt) {
          if (m.telegraphing) return void c.walk(c.world!, dt, 0);
          if (c.leapStep(dt)) return 'perch';
        },
      },
      perch: {
        enter() {
          self.anim.play('idle');
        },
        update(c, m) {
          c.facePlayer(c.world!);
          c.hold();
          if (m.stateTime < 1) return;
          const p = c.world!.player;
          return p.y + p.h < c.floorY - 24 ? 'bound' : 'pounce';
        },
      },
      bound: {
        telegraph: 0.35,
        enter() {
          const other = self.ledges.reduce((a, b) => (Math.abs(b.x - self.centerX) > Math.abs(a.x - self.centerX) ? b : a));
          self.startLeap(other.x, other.top);
        },
        update(c, m, dt) {
          if (m.telegraphing) return void c.hold();
          if (c.leapStep(dt)) return 'winded';
        },
      },
      winded: {
        vulnerable: true,
        enter() {
          self.anim.play('stun');
        },
        update(c, m) {
          c.hold();
          if (m.stateTime > 1.4) return 'perch';
        },
      },
      pounce: {
        telegraph: 0.6,
        enter() {
          const p = self.world!.player;
          self.startLeap(Math.max(self.arenaX + 16, Math.min(self.arenaX + self.arenaW - 16, p.centerX)), self.floorY);
        },
        update(c, m, dt) {
          if (m.telegraphing) return void c.hold();
          if (c.leapStep(dt)) {
            c.world!.camera.shake(3, 0.2);
            return 'shake';
          }
        },
      },
      shake: {
        enter() {
          self.anim.play('idle');
        },
        update(c, m, dt) {
          c.walk(c.world!, dt, 0);
          if (m.stateTime > 0.6) return 'climb';
        },
      },
    };
    this.init(
      [
        { name: 'prowl', until: 2 / 3, initial: 'pace', states: mk(210, 1.2, false) },
        { name: 'frenzy', until: 1 / 3, initial: 'pace', states: mk(260, 0.8, true) },
        { name: 'moonlight', until: 0, initial: 'moon', states: roofs },
      ],
      9,
    );
    this.windups = { lunge: ['crouch', 'lunge'], climb: ['crouch', 'lunge'], bound: ['crouch', 'lunge'], pounce: ['crouch', 'lunge'] };
    this.defeatLength = 2.8;
  }
  /** Defeat: he flickers between wolf and man, and Mr Grey the postman sits up, dazed. */
  protected defeatSprite(t: number): Sprite | null | undefined {
    const a = this.anim.anims;
    if (t < 0.4) return a.hit.frames[0];
    if (t < 1.4) return Math.floor(t * (6 + t * 6)) % 2 ? a.human.frames[0] : a.idle.frames[0];
    return a.human.frames[0];
  }
  world: World | null = null;
  update(world: World, dt: number): void {
    this.world = world;
    super.update(world, dt);
  }
  /** The arena's highest one-way ledges, as rooftops: centre x and top y. */
  findLedges(): void {
    const w = this.world;
    if (!w || this.ledges.length) return;
    const map = w.map;
    const x0 = Math.floor(this.arenaX / TILE);
    const x1 = Math.floor((this.arenaX + this.arenaW) / TILE);
    for (let ty = 0; ty < map.height; ty++) {
      let run = -1;
      for (let tx = x0; tx <= x1; tx++) {
        const on = tx < x1 && map.kindAt(tx, ty) === 'oneway';
        if (on && run < 0) run = tx;
        if (!on && run >= 0) {
          this.ledges.push({ x: ((run + tx) / 2) * TILE, top: ty * TILE });
          run = -1;
        }
      }
    }
    // the rooftops are the highest ledges (the lower ones are steps up)
    const top = Math.min(...this.ledges.map((l) => l.top));
    this.ledges = this.ledges.filter((l) => l.top === top);
    if (!this.ledges.length) this.ledges.push({ x: this.centerX, top: this.floorY });
  }
  nearestLedge(x: number): { x: number; top: number } {
    return this.ledges.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
  }
  startLeap(cx: number, bottom: number): void {
    const b = this.body;
    this.leap = { fx: b.x, fy: b.y, tx: cx - b.w / 2, ty: bottom - b.h, u: 0, time: 0.7 };
    this.dir = cx < this.centerX ? -1 : 1;
  }
  /** Move along the leap's arc; true once landed. */
  leapStep(dt: number): boolean {
    const L = this.leap;
    const b = this.body;
    b.px = b.x;
    b.py = b.y;
    L.u = Math.min(1, L.u + dt / L.time);
    b.x = L.fx + (L.tx - L.fx) * L.u;
    b.y = L.fy + (L.ty - L.fy) * L.u - 48 * 4 * L.u * (1 - L.u);
    b.vx = b.vy = 0;
    return L.u >= 1;
  }
  /** Stay put on a rooftop: no gravity, no drift. */
  hold(): void {
    const b = this.body;
    b.px = b.x;
    b.py = b.y;
    b.vx = b.vy = 0;
  }
  /** Silver only lands in the recovery window; pebbles just annoy him. */
  hit(world: World, kind: Weakness | 'melee' | 'pebble', damage: number, fromX: number): boolean {
    if (kind === 'silver' && !this.vulnerable) {
      world.particles.burst(fromX < this.centerX ? this.body.x : this.body.x + this.body.w, this.centerY, 'white', 3, 40);
      audio.play('tick');
      return false;
    }
    return super.hit(world, kind, damage, fromX);
  }
}

/* ------------------------------------------------------------------ */
/* Night 4: the Mummy (#26) — bandage grapple, water weakness           */
/* ------------------------------------------------------------------ */
export class Mummy extends Boss {
  id = 'mummy';
  name = 'THE MUMMY';
  weakness: Weakness = 'water';
  wet = 0;
  bandageLen = 0;
  grabbed = false;
  /** Phase three (#76): the floor sweep, and the kid it pinned. */
  sweepLen = 0;
  pinnedKid: string | null = null;
  constructor(x: number, y: number) {
    super(x, y - 30, 16, 30, MUMMY, MUMMY_PAL, 24, 32);
    const self = this;
    const mk = (speed: number, reach: number, shuffleTime: number): BossPhase<Mummy>['states'] => ({
      shuffle: {
        enter() {
          self.anim.play('idle');
          self.bandageLen = 0;
          self.grabbed = false;
        },
        update(c, m, dt) {
          c.facePlayer(c.world!);
          c.walk(c.world!, dt, c.dir * (c.wet > 0 ? speed * 0.4 : speed));
          if (m.stateTime > shuffleTime && c.wet <= 0 && Math.abs(c.world!.player.centerY - c.centerY) < 24) return 'grapple';
        },
      },
      grapple: {
        telegraph: 0.5,
        enter() {
          self.anim.play('grapple');
          self.facePlayer(self.world!);
        },
        update(c, m, dt) {
          c.walk(c.world!, dt, 0);
          if (m.telegraphing) return;
          const p = c.world!.player;
          if (!c.grabbed) {
            c.bandageLen = Math.min(reach, c.bandageLen + 220 * dt);
            const bx = c.dir > 0 ? c.centerX : c.centerX - c.bandageLen;
            const rect = { x: bx, y: c.body.y + 8, w: c.bandageLen, h: 6 };
            if (overlaps(rect, p)) {
              c.grabbed = true;
              audio.play('hit');
            }
            if (c.bandageLen >= reach && m.stateTime > 0.5 + reach / 220 + 0.2) return 'shuffle';
          } else {
            // reel the player in
            const pb = (p as unknown as { body: { x: number; vx: number; vy: number } }).body;
            pb.x += (c.centerX - p.centerX) * 6 * dt;
            pb.vx = 0;
            c.bandageLen = Math.abs(p.centerX - c.centerX);
            if (Math.abs(p.centerX - c.centerX) < 14) {
              p.hurt(c.world!, c.centerX);
              return 'shuffle';
            }
            if (m.stateTime > 2.5) return 'shuffle';
          }
        },
      },
      soaked: {
        vulnerable: true,
        enter() {
          self.anim.play('wet');
          self.bandageLen = 0;
          self.grabbed = false;
        },
        update(c, m, dt) {
          c.walk(c.world!, dt, -c.dir * 10);
          if (c.wet <= 0) return 'shuffle';
          if (m.stateTime > 4) return 'shuffle';
        },
      },
    });
    // #76: bandages sweep along the floor and pin a kid where they stand. Swap, and the kid who
    // steps out snaps the bandage: he staggers, open to anything.
    const base3 = mk(34, 110, 0.9);
    const wrapped: BossPhase<Mummy>['states'] = {
      ...base3,
      shuffle: {
        enter() {
          self.anim.play('idle');
          self.bandageLen = self.sweepLen = 0;
          self.grabbed = false;
        },
        update(c, m, dt) {
          c.facePlayer(c.world!);
          c.walk(c.world!, dt, c.dir * (c.wet > 0 ? 14 : 34));
          if (m.stateTime > 1 && c.wet <= 0) {
            const p = c.world!.player;
            return p.onGround && Math.abs(p.y + p.h - (c.body.y + c.body.h)) < 6 ? 'sweep' : 'grapple';
          }
        },
      },
      sweep: {
        telegraph: 0.6,
        enter() {
          self.anim.play('grapple');
          self.facePlayer(self.world!);
          self.sweepLen = 0;
        },
        update(c, m, dt) {
          c.walk(c.world!, dt, 0);
          if (m.telegraphing) return;
          c.sweepLen = Math.min(160, c.sweepLen + 260 * dt);
          const p = c.world!.player;
          if (!p.pinned && p.onGround && overlaps(c.sweepRect(), p)) {
            p.pinned = true;
            c.pinnedKid = c.world!.squad.active;
            audio.play('hit');
            return 'hold';
          }
          if (c.sweepLen >= 160 && m.stateTime > 0.6 + 0.9) return 'shuffle';
        },
      },
      hold: {
        update(c, m, dt) {
          c.walk(c.world!, dt, 0);
          const w = c.world!;
          const p = w.player;
          c.sweepLen = Math.abs(p.centerX - c.centerX);
          if (w.squad.active !== c.pinnedKid) {
            // a different kid steps out of the wrappings and the bandage snaps
            audio.play('break');
            w.particles.burst(p.centerX, p.y + p.h - 4, 'cream', 8, 70);
            return 'stagger';
          }
          if (m.stateTime > 2.4) {
            p.hurt(w, c.centerX);
            return 'shuffle';
          }
        },
        exit() {
          self.release();
        },
      },
      stagger: {
        vulnerable: true,
        enter() {
          self.anim.play('wet');
          self.sweepLen = 0;
        },
        update(c, m, dt) {
          c.walk(c.world!, dt, -c.dir * 15);
          if (m.stateTime > 1.6) return 'shuffle';
        },
      },
    };
    this.init(
      [
        { name: 'dusty', until: 2 / 3, initial: 'shuffle', states: mk(28, 80, 1.2) },
        { name: 'unravelling', until: 1 / 3, initial: 'shuffle', states: mk(40, 110, 0.7) },
        { name: 'wrapped', until: 0, initial: 'shuffle', states: wrapped },
      ],
      9,
    );
    this.windups = { grapple: ['windup', 'grapple'], sweep: ['windup', 'grapple'] };
    this.layer = 6; // over a pinned kid
    this.defeatLength = 2.6;
  }
  /** Defeat: the bandages unwind from the top down into a heap with two little eyes. */
  protected defeatSprite(t: number): Sprite | null | undefined {
    const a = this.anim.anims;
    if (t < 0.3) return a.hit.frames[0];
    return a.unravel.frames[Math.min(a.unravel.frames.length - 1, Math.floor((t - 0.3) / 0.28))];
  }
  world: World | null = null;
  update(world: World, dt: number): void {
    this.world = world;
    super.update(world, dt);
    if (this.defeatTime >= 0 || this.introTime > 0) return;
    if (this.wet > 0) this.wet -= dt;
    for (const v of world.all<Valve>('valve')) {
      const s = v.sprayRect;
      if (s && overlaps(s, this.body)) {
        if (this.wet <= 0 && world.hasPage(this.id)) {
          audio.play('splash');
          this.machine.transition('soaked');
        }
        this.wet = 3;
      }
    }
    this.machine.forcedVulnerable = this.wet > 0 && world.hasPage(this.id);
  }
  /** The floor sweep's reach, from his feet toward where he faces. */
  sweepRect(): { x: number; y: number; w: number; h: number } {
    const b = this.body;
    return { x: this.dir > 0 ? this.centerX : this.centerX - this.sweepLen, y: b.y + b.h - 6, w: this.sweepLen, h: 6 };
  }
  release(): void {
    if (this.world && this.pinnedKid) this.world.player.pinned = false;
    this.pinnedKid = null;
  }
  defeat(world: World): void {
    this.release();
    super.defeat(world);
  }
  /** Water damage comes from standing in the spray: any hit while wet hurts. */
  protected matchesWeakness(): boolean {
    return false;
  }
  contact(world: World): void {
    if (this.machine.state === 'grapple' && this.grabbed) return;
    if (this.machine.state === 'hold') return;
    super.contact(world);
  }
  draw(r: Renderer, cx: number, cy: number, alpha: number): void {
    super.draw(r, cx, cy, alpha);
    if (this.sweepLen > 0) {
      // the floor sweep, and wrappings round a pinned kid
      const y = this.body.y + this.body.h - 6 - cy;
      for (let i = 0; i < this.sweepLen; i += 4) {
        const x = this.dir > 0 ? this.centerX + i : this.centerX - i - 4;
        r.sprite(BANDAGE, BANDAGE_PAL, x - cx, y + Math.round(Math.sin((i + this.world!.time * 140) / 5)));
      }
      const p = this.world!.player;
      if (this.machine.state === 'hold')
        for (let k = 0; k < 3; k++) for (let i = 0; i < p.w + 2; i += 4) r.sprite(BANDAGE, BANDAGE_PAL, p.x - 1 + i - cx, p.y + p.h - 6 - k * 6 - cy);
    }
    if (this.bandageLen > 0) {
      const y = this.body.y + 9 - cy;
      for (let i = 0; i < this.bandageLen; i += 4) {
        const x = this.dir > 0 ? this.centerX + i : this.centerX - i - 4;
        r.sprite(BANDAGE, BANDAGE_PAL, x - cx, y + Math.round(Math.sin((i + this.world!.time * 100) / 6)));
      }
    }
  }
}

/* ------------------------------------------------------------------ */
/* Night 5: the Gill Creature (#27) — drain the arena to beat it        */
/* ------------------------------------------------------------------ */
export class GillCreature extends Boss {
  id = 'gill';
  name = 'THE GILL CREATURE';
  weakness: Weakness = 'drain';
  drained = false;
  arenaTop = 0;
  /** Phase three (#76): the arena's water tiles (to flood back), and how far the refill has got. */
  private waterTiles: { tx: number; ty: number }[] = [];
  flooding = false;
  private refill = 0;
  constructor(x: number, y: number) {
    super(x, y - 30, 20, 28, GILL, GILL_PAL, 32, 32);
    const self = this;
    this.init(
      [
        {
          name: 'swimming',
          until: 2 / 3,
          initial: 'lurk',
          states: {
            lurk: {
              enter() {
                self.anim.play('idle');
              },
              update(c, m, dt) {
                c.swim(dt, true);
                if (m.stateTime > 1.5) return rand() < 0.5 ? 'leap' : 'spit';
              },
            },
            leap: {
              telegraph: 0.5,
              enter() {
                self.facePlayer(self.world!);
              },
              update(c, m, dt) {
                if (m.telegraphing) {
                  c.swim(dt, true);
                  return;
                }
                if (m.stateTime < 0.5 + dt * 1.5) {
                  c.anim.play('attack');
                  c.body.vy = -260;
                  c.body.vx = c.dir * 120;
                  audio.play('splash');
                }
                c.fly(dt);
                if (m.stateTime > 1.6) return 'lurk';
              },
            },
            spit: {
              telegraph: 0.4,
              enter() {
                self.facePlayer(self.world!);
                self.anim.play('attack');
              },
              update(c, m, dt) {
                c.swim(dt, false);
                if (!m.telegraphing && m.stateTime < 0.4 + dt * 1.5) {
                  for (let i = -1; i <= 1; i++) c.world!.add(new Bubble(c.centerX, c.body.y, c.dir * 50, -70 + i * 30));
                }
                if (m.stateTime > 1.2) return 'lurk';
              },
            },
            gasp: {
              vulnerable: true,
              enter() {
                self.anim.play('gasp');
              },
              update(c, m, dt) {
                c.walk(c.world!, dt, c.dir * 20);
                if (c.body.hitWall) c.dir = -c.dir;
                if (m.stateTime > 3 && !c.drained) return 'lurk';
              },
            },
          },
        },
        {
          name: 'thrashing',
          until: 1 / 3,
          initial: 'lurk',
          states: {
            lurk: {
              enter() {
                self.anim.play('idle');
              },
              update(c, m, dt) {
                c.swim(dt, true);
                if (m.stateTime > 0.9) return 'leap';
              },
            },
            leap: {
              telegraph: 0.35,
              enter() {
                self.facePlayer(self.world!);
              },
              update(c, m, dt) {
                if (m.telegraphing) {
                  c.swim(dt, true);
                  return;
                }
                if (m.stateTime < 0.35 + dt * 1.5) {
                  c.anim.play('attack');
                  c.body.vy = -280;
                  c.body.vx = c.dir * 150;
                  audio.play('splash');
                  for (let i = -1; i <= 1; i += 2) c.world!.add(new Bubble(c.centerX, c.body.y, i * 60, -40));
                }
                c.fly(dt);
                if (m.stateTime > 1.5) return 'lurk';
              },
            },
            gasp: {
              vulnerable: true,
              enter() {
                self.anim.play('gasp');
              },
              update(c, m, dt) {
                c.walk(c.world!, dt, c.dir * 35);
                if (c.body.hitWall) c.dir = -c.dir;
                if (m.stateTime > 2.5 && !c.drained) return 'lurk';
              },
            },
          },
        },
        {
          // #76: he hauls the sluice shut and the arena floods again. The jammed sluice needs the
          // winch turned (only Pip fits) before Bruno can break it; meanwhile, geysers.
          name: 'flood',
          until: 0,
          initial: 'shut',
          onEnter() {
            self.shutSluice();
          },
          states: {
            shut: {
              telegraph: 1,
              enter() {
                self.anim.play('attack');
                audio.play('roar');
              },
              update(c, m, dt) {
                c.walk(c.world!, dt, 0);
                if (!m.telegraphing) return 'lurk';
              },
            },
            lurk: {
              enter() {
                self.anim.play('idle');
              },
              update(c, m, dt) {
                c.swim(dt, true);
                if (m.stateTime > 1.1) return rand() < 0.5 ? 'leap' : 'geyser';
              },
            },
            leap: {
              telegraph: 0.35,
              enter() {
                self.facePlayer(self.world!);
              },
              update(c, m, dt) {
                if (m.telegraphing) return void c.swim(dt, true);
                if (m.stateTime < 0.35 + dt * 1.5) {
                  c.anim.play('attack');
                  c.body.vy = -280;
                  c.body.vx = c.dir * 150;
                  audio.play('splash');
                }
                c.fly(dt);
                if (m.stateTime > 1.5) return 'lurk';
              },
            },
            geyser: {
              telegraph: 0.5,
              enter() {
                self.facePlayer(self.world!);
              },
              update(c, m, dt) {
                c.swim(dt, false);
                if (m.telegraphing) return;
                if (m.stateTime < 0.5 + dt * 1.5) {
                  const w = c.world!;
                  const x = Math.max(c.arenaX + TILE, Math.min(c.arenaX + c.arenaW - TILE - 14, w.nearestPlayer(c.centerX).centerX - 7));
                  w.add(new Geyser(x, w.waterLevel ?? c.arenaTop + 13 * TILE));
                }
                if (m.stateTime > 1.3) return 'lurk';
              },
            },
            gasp: {
              vulnerable: true,
              enter() {
                self.anim.play('gasp');
              },
              update(c, m, dt) {
                c.walk(c.world!, dt, c.dir * 35);
                if (c.body.hitWall) c.dir = -c.dir;
                if (m.stateTime > 2.5 && !c.drained) return 'lurk';
              },
            },
          },
        },
      ],
      9,
    );
    this.windups = { leap: ['coil', 'attack'], spit: ['coil', 'attack'], geyser: ['coil', 'attack'], shut: ['coil', 'attack'] };
    this.defeatLength = 2.6;
  }
  /** Defeat: beached, he flops onto his back and gasps. */
  protected defeatSprite(t: number): Sprite | null | undefined {
    const a = this.anim.anims;
    if (t < 0.3) return a.hit.frames[0];
    return a.flop.frames[Math.floor(t * 3) % a.flop.frames.length];
  }
  world: World | null = null;
  /** Swim along the water surface toward (or away from) the player. */
  swim(dt: number, chase: boolean): void {
    const w = this.world!;
    const b = this.body;
    const surface = (w.waterLevel ?? this.arenaTop + 160) - 10;
    this.facePlayer(w);
    b.px = b.x;
    b.py = b.y;
    b.vx = chase ? this.dir * 40 : 0;
    b.x = Math.max(this.arenaX + 2, Math.min(this.arenaX + this.arenaW - b.w - 2, b.x + b.vx * dt));
    b.y += (surface - b.y) * 4 * dt + Math.sin(w.time * 3) * 6 * dt;
    if (rand() < 0.1) w.particles.emit({ x: b.x + rand() * b.w, y: surface + 10, vx: 0, vy: -20, life: 0.4, colour: 'iceBlue', size: 1, gravity: 0, kind: 'drop' });
  }
  fly(dt: number): void {
    const b = this.body;
    b.px = b.x;
    b.py = b.y;
    b.vy += 500 * dt;
    b.x = Math.max(this.arenaX + 2, Math.min(this.arenaX + this.arenaW - b.w - 2, b.x + b.vx * dt));
    b.y += b.vy * dt;
  }
  /** The sluice slams shut and jams; the winch appears on the high ledge; the water comes back. */
  shutSluice(): void {
    const w = this.world;
    if (!w) return;
    w.find<Sluice>('sluice')?.repair();
    this.drained = false;
    this.machine.forcedVulnerable = false;
    this.flooding = true;
    this.refill = 0;
    if (!w.find('winch')) w.add(new Winch(this.arenaX + 13 * TILE, this.arenaTop + 6 * TILE - 16));
    w.camera.shake(4, 0.4);
  }
  update(world: World, dt: number): void {
    this.world = world;
    if (!this.waterTiles.length) {
      // remember where the water was, to flood it back in phase three
      const x0 = Math.floor(this.arenaX / TILE);
      for (let ty = 0; ty < world.map.height; ty++)
        for (let tx = x0; tx < x0 + this.arenaW / TILE; tx++) if (world.map.kindAt(tx, ty) === 'water') this.waterTiles.push({ tx, ty });
    }
    super.update(world, dt);
    if (this.defeatTime >= 0 || this.introTime > 0) return;
    if (this.flooding) {
      // one row back every 0.8 s, from the bottom up
      this.refill += dt;
      const rows = [...new Set(this.waterTiles.map((t) => t.ty))].sort((a, b) => b - a);
      const n = Math.min(rows.length, Math.floor(this.refill / 0.8) + 1);
      for (const t of this.waterTiles) if (rows.indexOf(t.ty) < n && world.map.kindAt(t.tx, t.ty) !== 'water') world.map.setTile(t.tx, t.ty, 8);
      world.waterLevel = rows[n - 1] * TILE;
      if (n >= rows.length) this.flooding = false;
    }
    const winch = world.find<Winch>('winch');
    const sluice = world.find<Sluice>('sluice');
    if (sluice && winch?.turned) sluice.locked = false;
    if (sluice?.broken && !this.drained) {
      this.drained = true;
      if (world.hasPage(this.id)) this.machine.transition('gasp');
    }
    if (this.drained) {
      // keep him beached on the floor
      this.body.ghost = false;
      this.machine.forcedVulnerable = world.hasPage(this.id);
      if (this.machine.state !== 'gasp' && world.hasPage(this.id)) this.machine.transition('gasp');
    } else this.body.ghost = true;
  }
  protected matchesWeakness(): boolean {
    return false;
  }
}

export function spawnBoss(id: string, x: number, y: number): Boss | null {
  switch (id) {
    case 'vampire':
      return new VampireCount(x, y);
    case 'giant':
      return new StitchedGiant(x, y);
    case 'wolfman':
      return new Wolfman(x, y);
    case 'mummy':
      return new Mummy(x, y);
    case 'gill':
      return new GillCreature(x, y);
    case 'invisible':
      return new InvisibleMan(x, y);
    default:
      return null;
  }
}

export const TILE_SIZE = TILE;
