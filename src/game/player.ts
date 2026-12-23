/**
 * The player (#8, #10, #11, #12, #14–#18). One entity that wears whichever kid
 * is active: hitbox, speed, jump and ability come from the Squad's current Kid.
 */
import { applyGravity, makeBody, stepBody, type Body } from '../engine/physics';
import type { Renderer } from '../engine/render';
import { Animator } from '../engine/sprites';
import { audio } from '../engine/audio';
import { TILE } from '../engine/constants';
import { KID_SHEETS } from './art/kids';
import { GarlicBomb, Shot } from './projectiles';
import { TUNING as T } from './tuning';
import { KIDS, type Kid, type KidId } from './squad';
import type { Player as IPlayer, World } from './world';
import type { Crate } from './objects';
import type { InputState } from '../engine/input';
import { FLASH_PAL } from './art/common';

export class Player implements IPlayer {
  kind = 'player';
  dead = false;
  layer = 5;
  body: Body;
  facing = 1;
  anim: Animator;
  kidId: KidId;
  // jump tuning
  private coyote = 0;
  private buffer = 0;
  private jumpHeld = false;
  private jumpsLeft = 0;
  // state
  crouching = false;
  climbing = false;
  private lookUpT = 0;
  private lookDownT = 0;
  /** What the camera should do vertically (#72): look after a held direction, lead a fall. */
  get look(): { v: number; vy: number } {
    return { v: this.lookUpT > Player.LOOK_DELAY ? -1 : this.lookDownT > Player.LOOK_DELAY ? 1 : 0, vy: this.body.vy };
  }
  static LOOK_DELAY = 0.45;
  hitStun = 0;
  invuln = 0;
  charge = 0;
  cooldown = 0;
  abilityAnim = 0;
  pushing = false;
  holdToJump = false;
  reducedFlash = false;
  private wasOnGround = true;

  constructor(x: number, y: number, kid: Kid) {
    this.kidId = kid.id;
    this.body = makeBody(x, y - kid.h, kid.w, kid.h);
    this.body.small = kid.small;
    this.anim = new Animator(KID_SHEETS[kid.id].anims, 'idle');
  }

  get x() { return this.body.x; }
  get y() { return this.body.y; }
  get w() { return this.body.w; }
  get h() { return this.body.h; }
  get vx() { return this.body.vx; }
  get vy() { return this.body.vy; }
  get onGround() { return this.body.onGround; }
  get centerX() { return this.body.x + this.body.w / 2; }
  get centerY() { return this.body.y + this.body.h / 2; }

  respawn(x: number, y: number): void {
    this.body.x = x;
    this.body.y = y - this.body.h;
    this.body.px = this.body.x;
    this.body.py = this.body.y;
    this.body.vx = this.body.vy = 0;
    this.hitStun = 0;
    this.invuln = 1;
    this.climbing = false;
    this.crouching = false;
    this.pinned = false;
    this.pounding = false;
    this.cling = 0;
  }

  /** Would this kid fit where the player stands, upright or crouched? Changes nothing (the swap picker, #78). */
  fits(world: World, kid: Kid): boolean {
    const b = this.body;
    const feet = b.y + b.h;
    const nx = b.x + b.w / 2 - kid.w / 2;
    const h = this.crouching ? kid.crouchH : kid.h;
    if (!world.map.rectSolid(nx, feet - h, kid.w, h, kid.small)) return true;
    return !this.crouching && !world.map.rectSolid(nx, feet - kid.crouchH, kid.w, kid.crouchH, kid.small);
  }

  /** Swap to a particular kid with the usual freeze, flash and sound. False if they don't fit here. */
  swapToKid(world: World, id: KidId): boolean {
    if (world.players.some((p) => (p as unknown) !== this && p.kidId === id)) return false; // the other player has them (#77)
    if (!this.wear(world, KIDS[id])) return false;
    if (!this.p2) world.squad.swapTo(id);
    audio.play(`swap:${id}`); // each kid has a voice (#81)
    world.freezeFrame(T.swapFreezeTicks, this.reducedFlash ? undefined : 'white');
    world.particles.burst(this.centerX, this.centerY, 'white', 6, 50);
    return true;
  }

  /** Change the worn kid: keep feet planted, resize hitbox. Fails if the new body wouldn't fit. */
  wear(world: World, kid: Kid): boolean {
    const b = this.body;
    const feet = b.y + b.h;
    const cx = b.x + b.w / 2;
    const h = this.crouching ? kid.crouchH : kid.h;
    const nx = cx - kid.w / 2;
    const ny = feet - h;
    if (world.map.rectSolid(nx, ny, kid.w, h, kid.small)) {
      // try crouched
      if (!this.crouching && !world.map.rectSolid(nx, feet - kid.crouchH, kid.w, kid.crouchH, kid.small)) {
        this.crouching = true;
        b.y = feet - kid.crouchH;
        b.h = kid.crouchH;
      } else return false;
    } else {
      b.y = ny;
      b.h = h;
    }
    b.x = nx;
    b.w = kid.w;
    b.small = kid.small;
    this.kidId = kid.id;
    const cur = this.anim.current;
    this.anim = new Animator(KID_SHEETS[kid.id].anims, cur in KID_SHEETS[kid.id].anims ? cur : 'idle');
    this.jumpsLeft = kid.doubleJump && !b.onGround ? 1 : 0;
    return true;
  }

  /** Bound by the Mummy's bandages (#76). */
  pinned = false;
  /** Bruno's ground pound, on its way down (#74). */
  pounding = false;
  /** Pip clinging to a wall (#74): -1 left, 1 right, 0 not. */
  cling = 0;
  /** The wall Pip last touched, and how long a wall jump off it is still allowed. */
  private wallSide = 0;
  private wallCoyote = 0;
  /** After a wall jump, a moment where the stick can't pull Pip straight back. */
  private wallLock = 0;
  /** Extra horizontal speed for the next physics step only (currents, #71). */
  push = 0;

  /** Knock back without damage (sprinklers, #71). */
  shove(fromX: number, strength = 1): void {
    const dir = this.centerX < fromX ? -1 : 1;
    this.body.vx = dir * T.knockbackX * strength;
    this.body.vy = T.knockbackY * strength;
    this.hitStun = Math.max(this.hitStun, T.hitStun);
    this.climbing = false;
  }

  hurt(world: World, fromX: number, dmg = 1): boolean {
    if (this.invuln > 0 || this.dead) return false;
    const died = world.squad.damage(dmg);
    this.hitStun = T.hitStun;
    this.invuln = T.invulnTime;
    const dir = this.centerX < fromX ? -1 : 1;
    this.body.vx = dir * T.knockbackX;
    this.body.vy = T.knockbackY;
    this.climbing = false;
    this.charge = 0;
    this.anim.play('hurt', true);
    audio.play(`hurt:${this.kidId}`);
    world.camera.shake(3, 0.2);
    world.freezeFrame(3, this.reducedFlash ? undefined : 'red');
    if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(60);
    if (died) {
      this.dead = true;
      audio.play('die');
      world.particles.burst(this.centerX, this.centerY, 'white', 14, 110);
      world.save.recordDeath(world.nightId, this.centerX, this.centerY);
      world.events.onPlayerDeath();
    }
    return true;
  }

  /** Player two in co-op (#77): its own kid and its own input; the squad's active kid stays player one's. */
  p2 = false;
  /** This player's controls; player one reads the world's. */
  input: InputState | null = null;
  /** The kid this player is wearing. */
  get kid(): Kid {
    return KIDS[this.kidId];
  }

  update(world: World, dt: number): void {
    const kid = this.p2 ? this.kid : world.squad.kid;
    const input = this.input ?? world.input;
    const b = this.body;
    const map = world.map;
    if (!this.p2) world.squad.tick();
    if (this.invuln > 0) this.invuln -= dt;
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.abilityAnim > 0) this.abilityAnim -= dt;
    if (this.hitStun > 0) this.hitStun -= dt;
    const stunned = this.hitStun > 0 || this.pinned;
    if (this.pinned) b.vx = 0;

    // --- swap (#14): not during hit-stun; kids who wouldn't fit here are skipped. Pinned kids can swap (#76). ---
    if (input.pressed('swap') && this.hitStun <= 0 && world.squad.swapFreeze === 0 && !this.pounding) {
      const squad = world.squad;
      const prev = this.p2 ? this.kidId : squad.active;
      // in co-op, the other player's kid is taken (#77)
      const taken = world.players.filter((p) => (p as unknown) !== this).map((p) => p.kidId);
      for (let i = 1; i < squad.unlocked.length; i++) {
        const next = squad.unlocked[(squad.unlocked.indexOf(prev) + i) % squad.unlocked.length];
        if (taken.includes(next)) continue;
        if (this.swapToKid(world, next)) return;
      }
      audio.play('tick'); // nobody else fits here
    }

    // --- ladders (#11) ---
    const onLadderTile = map.rectHas(b.x + 2, b.y, b.w - 4, b.h, 'ladder');
    const ladderBelow = map.kindAtPx(this.centerX, b.y + b.h + 1) === 'ladder';
    if (!stunned && !this.climbing && onLadderTile && (input.isDown('up') || (input.isDown('down') && !b.onGround))) this.startClimb(b);
    if (!stunned && !this.climbing && ladderBelow && b.onGround && input.isDown('down') && !onLadderTile) {
      this.startClimb(b);
      b.y += 2;
    }
    if (this.climbing) {
      if (!map.rectHas(b.x + 2, b.y, b.w - 4, b.h, 'ladder') && !ladderBelow) this.climbing = false;
      else if (!map.rectHas(b.x + 2, b.y, b.w - 4, b.h, 'ladder') && ladderBelow && input.axisY < 0) {
        // climbed off the top: stand on the ladder's top tile
        this.climbing = false;
        b.y = Math.floor((b.y + b.h) / TILE + 1) * TILE - b.h;
        b.vy = 0;
        b.onGround = true;
      }
      else if (input.pressed('jump')) {
        this.climbing = false;
        b.vy = -kid.jump * 0.6;
      } else {
        b.vy = input.axisY * T.climbSpeed;
        b.vx = input.axisX * T.climbSpeed * 0.6;
        b.ghost = true;
        stepBody(b, map, dt);
        b.ghost = false;
        if (map.rectSolid(b.x, b.y, b.w, b.h, b.small)) {
          // climbed into a solid: undo vertical move
          b.y = b.py;
        }
        if (input.axisY === 0 && input.axisX === 0) this.anim.update(0);
        else {
          this.anim.play('climb');
          this.anim.update(dt);
        }
        // standing on ground at the ladder's foot ends climbing
        if (input.axisY > 0 && map.rectSolid(b.x, b.y + 1, b.w, b.h, b.small)) this.climbing = false;
        this.wasOnGround = b.onGround;
        return;
      }
    }

    // --- look up / down (#72): hold a direction while standing still ---
    const still = b.onGround && Math.abs(b.vx) < 5 && !this.climbing && !stunned;
    this.lookUpT = still && input.isDown('up') && !onLadderTile ? this.lookUpT + dt : 0;
    this.lookDownT = still && input.isDown('down') && !ladderBelow ? this.lookDownT + dt : 0;

    // --- crouch / crawl (#12) ---
    const wantCrouch = !stunned && b.onGround && input.isDown('down') && input.axisY > 0 && !this.climbing;
    if (wantCrouch && !this.crouching) {
      this.crouching = true;
      b.y += kid.h - kid.crouchH;
      b.h = kid.crouchH;
    } else if (!wantCrouch && this.crouching) {
      const ny = b.y - (kid.h - kid.crouchH);
      if (!map.rectSolid(b.x, ny, b.w, kid.h, b.small)) {
        this.crouching = false;
        b.y = ny;
        b.h = kid.h;
      }
    }

    // --- horizontal movement ---
    const ax = stunned ? 0 : input.axisX;
    let speed = kid.speed * (this.crouching ? T.crawlSpeed : 1);
    if (this.charge > 0 && kid.ability === 'slingshot') speed *= 0.5;
    const target = ax * speed;
    const rate = (b.onGround ? (ax === 0 ? T.decel : T.accel) : T.accel * T.airControl) * dt;
    if (this.wallLock > 0) this.wallLock -= dt;
    if (this.pounding) b.vx = 0;
    else if ((!stunned || b.onGround) && this.wallLock <= 0) {
      if (b.vx < target) b.vx = Math.min(target, b.vx + rate);
      else if (b.vx > target) b.vx = Math.max(target, b.vx - rate);
    }
    if (ax !== 0 && !stunned && this.wallLock <= 0) {
      if (this.facing !== ax && b.onGround) world.particles.dust(this.centerX, b.y + b.h, this.facing);
      this.facing = ax;
    }

    // --- Pip's wall cling (#74): hold towards a wall in the air to slide down it ---
    const canCling = kid.ability === 'small' && world.save.hasUpgrade('cling') && !b.onGround && !this.climbing && !stunned;
    let touch = 0;
    if (canCling) {
      if (map.rectSolid(b.x + b.w, b.y + 2, 1, b.h - 4, b.small)) touch = 1;
      else if (map.rectSolid(b.x - 1, b.y + 2, 1, b.h - 4, b.small)) touch = -1;
    }
    const wasClinging = this.cling;
    this.cling = touch !== 0 && input.axisX === touch && b.vy > -60 ? touch : 0;
    if (this.cling && !wasClinging) world.particles.dust(this.cling > 0 ? b.x + b.w : b.x, b.y + 4, -this.cling);
    if (touch) {
      this.wallSide = touch;
      this.wallCoyote = 0.1;
    } else this.wallCoyote -= dt;

    // --- jump (#8): coyote, buffer, variable height, double jump (#18) ---
    if (b.onGround) {
      this.coyote = T.coyoteTime;
      this.jumpsLeft = kid.doubleJump ? 1 : 0;
    } else this.coyote -= dt;
    if (input.pressed('jump') || (this.holdToJump && input.isDown('jump') && b.onGround && !this.jumpHeld)) this.buffer = T.jumpBuffer;
    else this.buffer -= dt;
    const dropThrough = input.isDown('down') && input.pressed('jump') && b.onGround;
    if (dropThrough && (map.rectHas(b.x, b.y + b.h, b.w, 2, 'oneway') || map.rectHas(b.x, b.y + b.h, b.w, 2, 'phantom')) && !map.rectSolid(b.x, b.y + b.h + 1, b.w, 1, b.small)) {
      b.dropThrough = true;
      b.y += 1;
      b.onGround = false;
      this.buffer = 0;
      this.coyote = 0;
    } else if (this.buffer > 0 && !stunned && !this.crouching) {
      if (this.coyote > 0) {
        this.doJump(world, kid.jump);
      } else if (canCling && this.wallCoyote > 0) {
        // wall jump (#74): up and away from the wall
        this.doJump(world, kid.jump);
        b.vx = -this.wallSide * T.wallJumpX;
        this.facing = -this.wallSide;
        this.wallLock = T.wallJumpLock;
        this.wallCoyote = 0;
        this.cling = 0;
        this.jumpsLeft = kid.doubleJump ? 1 : 0;
        world.particles.dust(this.wallSide > 0 ? b.x + b.w : b.x, b.y + b.h - 4, -this.wallSide);
      } else if (this.jumpsLeft > 0 && input.pressed('jump')) {
        this.jumpsLeft--;
        this.doJump(world, kid.jump * 0.9);
        this.flipTime = 0.28;
        world.particles.dust(this.centerX, b.y + b.h, 0, 'yellow');
      }
    }
    if (input.isDown('jump')) this.jumpHeld = true;
    else {
      if (this.jumpHeld && b.vy < 0 && !stunned) b.vy *= T.shortHopCut;
      this.jumpHeld = false;
    }
    if (!input.isDown('down')) b.dropThrough = false;

    // --- abilities (#15–#17) ---
    if (!stunned) this.ability(world, kid, dt);

    // --- Bruno's ground pound (#74): down in the air ---
    if (kid.ability === 'strength' && !stunned && !b.onGround && !this.climbing && !this.pounding && input.pressed('down') && world.save.hasUpgrade('pound')) {
      this.pounding = true;
      this.charge = 0;
      b.vx = 0;
      b.vy = Math.max(b.vy, T.poundSpeed);
      audio.play('lob');
    }

    // --- physics ---
    const vyBefore = b.vy;
    const inWater = map.rectHas(b.x, b.y + b.h / 2, b.w, b.h / 2, 'water');
    applyGravity(b, dt, inWater ? 0.4 : 1);
    if (inWater && b.vy > 80) b.vy = 80;
    if (this.pounding) b.vy = Math.max(b.vy, T.poundSpeed);
    if (this.cling) {
      b.vy = Math.min(b.vy, T.wallSlide);
      this.jumpsLeft = kid.doubleJump ? 1 : 0;
    }
    // a current adds to this step's speed only; walls still stop it
    const pushed = this.push;
    this.push = 0;
    if (pushed) {
      const own = b.vx;
      b.vx = own + pushed;
      stepBody(b, map, dt);
      if (b.vx !== 0) b.vx = own;
    } else stepBody(b, map, dt);
    if (b.dropThrough && !map.rectHas(b.x, b.y - 2, b.w, b.h + 4, 'oneway') && !map.rectHas(b.x, b.y - 2, b.w, b.h + 4, 'phantom')) b.dropThrough = false;
    if (this.pounding && (b.onGround || this.climbing)) this.land(world);
    else if (b.onGround && !this.wasOnGround && vyBefore > 120) {
      audio.play('land');
      world.particles.dust(this.centerX, b.y + b.h, 0);
      this.landTime = 0.1;
    }
    if (this.landTime > 0) this.landTime -= dt;
    if (this.flipTime > 0) this.flipTime -= dt;
    this.wasOnGround = b.onGround;

    // --- hazards ---
    if (map.rectHas(b.x + 2, b.y + b.h - 4, b.w - 4, 4, 'spike')) this.hurt(world, this.centerX - this.facing * 10);
    if (b.y > map.pixelHeight + 32) {
      // fell out of the level: the end for player one; player two loses a heart and comes back beside them (#77)
      this.invuln = 0;
      if (this.p2) {
        if (!this.hurt(world, this.centerX, 1) || !this.dead) this.respawn(world.player.centerX - this.w / 2, world.player.y + world.player.h);
      } else this.hurt(world, this.centerX, world.squad.hp);
    }

    // --- crates (#17) ---
    this.pushing = false;
    if (kid.ability === 'strength' && b.onGround && ax !== 0) {
      for (const c of world.all<Crate>('crate')) {
        const touching = c.body.y < b.y + b.h && c.body.y + c.body.h > b.y && (ax > 0 ? Math.abs(c.body.x - (b.x + b.w)) < 2 : Math.abs(c.body.x + c.body.w - b.x) < 2);
        if (touching) {
          c.push(world, ax, dt);
          this.pushing = true;
        }
      }
    }

    // --- animation ---
    this.pickAnim(stunned, ax);
    this.anim.update(dt);
  }

  private landTime = 0;
  private flipTime = 0;

  /** A ground pound lands (#74): cracked floors under Bruno break and he drops through; anything else shakes. */
  private land(world: World): void {
    const b = this.body;
    const map = world.map;
    const ty = Math.floor((b.y + b.h + 1) / TILE);
    let broke = false;
    for (let tx = Math.floor(b.x / TILE); tx <= Math.floor((b.x + b.w - 1) / TILE); tx++) {
      const k = map.kindAt(tx, ty);
      if (k === 'brittle' || k === 'cracked') {
        map.setTile(tx, ty, 0);
        world.particles.burst(tx * TILE + 8, ty * TILE + 8, 'lightGrey', 12, 100);
        broke = true;
      }
    }
    world.camera.shake(broke ? 4 : 3, 0.2);
    if (broke) {
      // straight on through
      audio.play('break');
      b.onGround = false;
      return;
    }
    this.pounding = false;
    audio.play('pound');
    world.particles.dust(this.centerX - 6, b.y + b.h, -1);
    world.particles.dust(this.centerX + 6, b.y + b.h, 1);
    this.landTime = 0.15;
    // the shockwave stuns anything standing close
    for (const t of world.hittables(b.x - 24, b.y + b.h - 16, b.w + 48, 18)) {
      t.hit(world, 'melee', 1, this.centerX);
      t.stun?.(1.5);
    }
  }

  private startClimb(b: Body): void {
    this.climbing = true;
    this.crouching = false;
    b.vx = 0;
    b.vy = 0;
    // snap to ladder column
    const tx = Math.floor((b.x + b.w / 2) / TILE);
    b.x = tx * TILE + (TILE - b.w) / 2;
  }

  private doJump(world: World, v: number): void {
    this.body.vy = -v;
    this.buffer = 0;
    this.coyote = 0;
    this.body.onGround = false;
    audio.play('jump');
    world.particles.dust(this.centerX, this.body.y + this.body.h, 0);
  }

  private ability(world: World, kid: Kid, dt: number): void {
    const input = this.input ?? world.input;
    const b = this.body;
    const sx = this.facing > 0 ? b.x + b.w : b.x;
    const sy = b.y + (this.crouching ? b.h / 2 : 8);
    switch (kid.ability) {
      case 'slingshot': {
        if (input.isDown('action') && this.cooldown <= 0) {
          if (this.charge === 0) audio.play('charge');
          this.charge += dt;
        }
        if (input.released('action') && this.cooldown <= 0) {
          const squad = world.squad;
          const ricochet = world.save.hasUpgrade('ricochet') ? 1 : 0;
          if (this.charge >= T.chargeTime) {
            world.add(new Shot(sx, sy, this.facing, 'charged', T.chargedSpeed, ricochet));
            world.camera.shake(1, 0.08);
          } else if (input.isDown('up') && squad.silver > 0) {
            squad.silver--;
            world.add(new Shot(sx, sy, this.facing, 'silver', T.silverSpeed, ricochet));
          } else {
            world.add(new Shot(sx, sy, this.facing, 'pebble', T.pebbleSpeed, ricochet));
          }
          audio.play('shoot');
          this.charge = 0;
          this.cooldown = 0.18;
          this.abilityAnim = 0.2;
          this.anim.play('ability', true);
        }
        if (!input.isDown('action')) this.charge = 0;
        break;
      }
      case 'garlic': {
        if (input.pressed('action') && this.cooldown <= 0) {
          world.add(new GarlicBomb(sx, b.y + 4, this.facing, T.bombSpeed));
          audio.play('lob');
          this.cooldown = T.bombCooldown;
          this.abilityAnim = 0.25;
          this.anim.play('ability', true);
        }
        break;
      }
      case 'strength': {
        if (input.pressed('action') && this.cooldown <= 0) {
          this.cooldown = T.punchCooldown;
          this.abilityAnim = 0.25;
          this.anim.play('ability', true);
          const px = this.facing > 0 ? b.x + b.w : b.x - 12;
          const py = b.y + 4;
          // break cracked tiles in reach
          let broke = false;
          for (let ty = Math.floor(py / TILE); ty <= Math.floor((py + b.h - 8) / TILE); ty++) {
            const tx = Math.floor((px + 6) / TILE);
            if (world.map.kindAt(tx, ty) === 'cracked') {
              world.map.setTile(tx, ty, 0);
              world.particles.burst(tx * TILE + 8, ty * TILE + 8, 'lightGrey', 10, 90);
              broke = true;
            }
          }
          if (broke) {
            audio.play('break');
            world.camera.shake(3, 0.15);
          } else audio.play('push');
          for (const t of world.hittables(px, py, 12, b.h - 4)) t.hit(world, 'melee', 1, this.centerX);
        }
        break;
      }
      case 'small':
        // Pip's abilities are passive: small body, double jump.
        break;
    }
  }

  private pickAnim(stunned: boolean, ax: number): void {
    const b = this.body;
    const has = (n: string) => n in this.anim.anims;
    if (stunned) return this.anim.play('hurt');
    if (this.pounding) return this.anim.play('ability');
    if (this.cling && has('climb')) return this.anim.play('climb');
    if (this.abilityAnim > 0) return this.anim.play('ability');
    if (this.charge > 0.08 && has('aim')) return this.anim.play('aim');
    if (this.flipTime > 0 && has('flip') && !b.onGround) return this.anim.play('flip');
    if (this.crouching) return this.anim.play(ax !== 0 ? 'crawl' : 'crouch');
    if (this.pushing && has('push')) return this.anim.play('push');
    if (!b.onGround) return this.anim.play(b.vy < -70 ? 'jump' : b.vy < 70 ? 'apex' : 'fall');
    if (this.landTime > 0) return this.anim.play('land');
    if (ax !== 0) return this.anim.play('run');
    this.anim.play('idle');
  }

  draw(r: Renderer, cx: number, cy: number, alpha: number): void {
    if (this.dead) return;
    // i-frame flicker (#10); reduced-flash mode uses a steadier 1-in-4 skip
    if (this.invuln > 0) {
      const t = Math.floor(this.invuln * 30);
      if (this.reducedFlash ? t % 4 === 0 : t % 2 === 0) return;
    }
    const b = this.body;
    const sheet = KID_SHEETS[this.kidId];
    const sprite = this.anim.sprite;
    const x = b.px + (b.x - b.px) * alpha - cx;
    const y = b.py + (b.y - b.py) * alpha - cy;
    const sx = x + b.w / 2 - sheet.w / 2;
    const sy = y + b.h - sprite.h;
    const pal = (this.worldRef?.squad.swapFlash ?? 0) > 0 && !this.p2 ? FLASH_PAL : this.p2 ? this.kid.palette : (this.worldRef?.squad.kid.palette ?? FLASH_PAL);
    // squash and stretch (#9) are drawn as dedicated land/jump frames, so pixels stay square
    r.sprite(sprite, pal, sx, sy, this.facing < 0);
  }

  /** Set by the scene so draw can read the squad palette without a world param. */
  worldRef: World | null = null;
}

