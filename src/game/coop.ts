/**
 * Two-player co-op (#77): what the shared camera follows, and the tether that
 * brings a player left behind back to the other.
 */
import { SCREEN_H, SCREEN_W } from '../engine/constants';
import type { Look } from '../engine/camera';

export interface CoopPlayer {
  readonly centerX: number;
  readonly centerY: number;
  readonly facing: number;
  readonly look: { v: number; vy: number };
  readonly dead: boolean;
  readonly onGround: boolean;
  readonly w: number;
  readonly y: number;
  readonly h: number;
  respawn(x: number, feetY: number): void;
}

/** The camera's target: player one alone, or the middle of both, leaning a quarter of the way toward whoever is ahead. */
export function coopFocus(a: CoopPlayer, b: CoopPlayer | null): { x: number; y: number; facing: number; look: Look } {
  if (!b || b.dead) return { x: a.centerX, y: a.centerY, facing: a.facing, look: a.look };
  const lead = b.centerX > a.centerX ? b : a;
  // too far apart for one screen: follow whoever is ahead; the other gets the arrow and the pull
  if (Math.abs(a.centerX - b.centerX) > SCREEN_W - 48 || Math.abs(a.centerY - b.centerY) > SCREEN_H - 80) return { x: lead.centerX, y: lead.centerY, facing: lead.facing, look: lead.look };
  const mx = (a.centerX + b.centerX) / 2;
  return { x: mx + (lead.centerX - mx) * 0.25, y: (a.centerY + b.centerY) / 2, facing: lead.facing, look: { vy: Math.max(a.look.vy, b.look.vy) } };
}

/**
 * When the players drift too far apart for one screen, the one left behind
 * gets an arrow at the screen's edge, and after `pull` seconds is brought to
 * the other (once that player is standing on something).
 */
export class Tether<P extends CoopPlayer> {
  /** The player off screen, if either is. */
  stray: P | null = null;
  t = 0;
  constructor(public pull = 2) {}
  /** Returns the player it pulled this tick, if any. */
  update(a: P, b: P | null, cam: { x: number; y: number }, dt: number): P | null {
    if (!b) {
      this.stray = null;
      return null;
    }
    const off = (p: P) => p.centerX < cam.x || p.centerX > cam.x + SCREEN_W || p.centerY < cam.y || p.centerY > cam.y + SCREEN_H + 8;
    this.stray = off(b) ? b : off(a) ? a : null;
    if (!this.stray) {
      this.t = 0;
      return null;
    }
    this.t += dt;
    const s = this.stray;
    const leader = s === a ? b : a;
    if (this.t < this.pull || !leader.onGround || leader.dead) return null;
    s.respawn(leader.centerX - s.w / 2, leader.y + leader.h);
    this.t = 0;
    this.stray = null;
    return s;
  }
  reset(): void {
    this.stray = null;
    this.t = 0;
  }
}
