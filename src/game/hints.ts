/**
 * Contextual hints (#79): the two places playtests show players get stuck
 * are the squad's gates (a vent only Pip fits, a crate only Bruno moves) and
 * bosses that cannot be hurt until their manual page is found. The tracker
 * watches for being stuck and says the one thing that unsticks you, once
 * per night per hint. Pure logic: the night scene feeds it and draws it.
 */
import type { KidId } from './squad';
import type { Action } from '../engine/input';

export type GateKind = 'vent' | 'cracked' | 'crate' | 'sluice';

export interface Gate {
  kind: GateKind;
  x: number;
  y: number;
}

export interface Hint {
  /** Shown at most once per night. */
  id: string;
  /** A button prompt line: the action's button, then this label. */
  prompt?: { action: Action; label: string };
  text: string;
  /** Where to point the bubble (world pixels), usually the player. */
  x: number;
  y: number;
}

/** Who gets past each gate. */
export const GATE_KID: Record<GateKind, KidId> = { vent: 'little', cracked: 'big', crate: 'big', sluice: 'big' };
const KID_NAME: Record<KidId, string> = { sling: 'CASEY', garlic: 'MO', big: 'BRUNO', little: 'PIP' };
const GATE_TEXT: Record<GateKind, string> = {
  vent: 'ONLY PIP FITS THROUGH VENTS.',
  cracked: 'BRUNO PUNCHES THROUGH CRACKED WALLS.',
  crate: 'BRUNO PUSHES CRATES. PIP CAN DOUBLE JUMP UP.',
  sluice: 'BRUNO CAN BREAK THE SLUICE GATE.',
};

/** Deaths this close together (px) count as being stuck in one place. */
export const CLUSTER_RADIUS = 48;
export const CLUSTER_DEATHS = 3;
/** Seconds near a gate with a kid who can't pass it. */
export const GATE_WAIT = 45;
/** How close (px) counts as "at" a gate. */
export const GATE_RADIUS = 64;
/** Hits that spark off a boss before saying why. */
export const SHRUGS = 5;

export interface DeathPlace {
  /** The active boss, if the death was in an arena. */
  boss?: { id: string; name: string; hasPage: boolean; weakness: string };
  /** Spikes or water close by. */
  hazard?: boolean;
}

export class HintTracker {
  private shown = new Set<string>();
  private deaths: { x: number; y: number }[] = [];
  private waited: number[];
  private shrugs = 0;

  constructor(private gates: Gate[]) {
    this.waited = gates.map(() => 0);
  }

  private once(h: Hint): Hint | null {
    if (this.shown.has(h.id)) return null;
    this.shown.add(h.id);
    return h;
  }

  private gateHint(g: Gate, x: number, y: number): Hint {
    const kid = GATE_KID[g.kind];
    return { id: `gate:${g.kind}`, prompt: { action: 'swap', label: `SWAP TO ${KID_NAME[kid]}` }, text: GATE_TEXT[g.kind], x, y };
  }

  /** The nearest gate within `r` px that the active kid can't pass. */
  private blockingGate(x: number, y: number, active: KidId, r: number): Gate | null {
    let best: Gate | null = null;
    let bd = r;
    for (const g of this.gates) {
      const d = Math.hypot(g.x - x, g.y - y);
      if (d <= bd && GATE_KID[g.kind] !== active) [best, bd] = [g, d];
    }
    return best;
  }

  /** A death at (x, y). Three close together get a hint about what is there. */
  death(x: number, y: number, active: KidId, place: DeathPlace = {}): Hint | null {
    this.deaths.push({ x, y });
    const near = this.deaths.filter((d) => Math.hypot(d.x - x, d.y - y) <= CLUSTER_RADIUS);
    if (near.length < CLUSTER_DEATHS) return null;
    if (place.boss) {
      const b = place.boss;
      return b.hasPage
        ? this.once({ id: `boss:${b.id}:weakness`, text: `${b.name}: ${b.weakness}`, x, y })
        : this.once(this.pagelessHint(b.id, b.name, x, y));
    }
    const gate = this.blockingGate(x, y, active, GATE_RADIUS * 1.5);
    if (gate) return this.once(this.gateHint(gate, x, y));
    if (place.hazard) return this.once({ id: 'hazard', prompt: { action: 'jump', label: 'HOLD TO JUMP HIGHER' }, text: 'A RUNNING JUMP CLEARS IT.', x, y });
    return this.once({ id: 'stuck', prompt: { action: 'swap', label: 'HOLD TO PICK A KID' }, text: 'ANOTHER KID MIGHT GET PAST HERE.', x, y });
  }

  /** Called every tick of play: time spent at a gate with the wrong kid. */
  tick(dt: number, x: number, y: number, active: KidId): Hint | null {
    for (let i = 0; i < this.gates.length; i++) {
      const g = this.gates[i];
      if (Math.hypot(g.x - x, g.y - y) > GATE_RADIUS) continue;
      if (GATE_KID[g.kind] === active) {
        this.waited[i] = 0; // the right kid is here: no need to say anything
        continue;
      }
      this.waited[i] += dt;
      if (this.waited[i] >= GATE_WAIT) return this.once(this.gateHint(g, x, y));
    }
    return null;
  }

  private pagelessHint(id: string, name: string, x: number, y: number): Hint {
    return { id: `boss:${id}:page`, prompt: { action: 'pause', label: 'MANUAL' }, text: `${name} SHRUGS OFF EVERYTHING UNTIL HIS MANUAL PAGE IS FOUND.`, x, y };
  }

  /** A hit that sparked off a boss. Five without the page get the reason. */
  shrug(bossId: string, name: string, pageMissing: boolean, x: number, y: number): Hint | null {
    if (!pageMissing) return null;
    this.shrugs++;
    return this.shrugs >= SHRUGS ? this.once(this.pagelessHint(bossId, name, x, y)) : null;
  }
}

/** Gates from the map: vent and cracked tiles (adjacent tiles merge into one) plus crates and sluices. */
export function findGates(tiles: { kind: string; x: number; y: number }[], objects: { type: string; x: number; y: number }[]): Gate[] {
  const gates: Gate[] = [];
  for (const t of tiles) {
    if (t.kind !== 'vent' && t.kind !== 'cracked') continue;
    if (gates.some((g) => g.kind === t.kind && Math.hypot(g.x - t.x, g.y - t.y) <= 40)) continue;
    gates.push({ kind: t.kind, x: t.x, y: t.y });
  }
  for (const o of objects) if (o.type === 'crate' || o.type === 'sluice') gates.push({ kind: o.type, x: o.x, y: o.y });
  return gates;
}
