/**
 * Contextual hints (#79): the two places playtests show players get stuck
 * are the squad's gates (a vent only Pip fits, a crate only Bruno moves) and
 * bosses that cannot be hurt until their manual page is found. The tracker
 * watches for being stuck and says the one thing that unsticks you, once
 * per night per hint. Pure logic: the night scene feeds it and draws it.
 */
import type { KidId } from './squad';
import type { Action } from '../engine/input';
import { UPGRADES, UPGRADE_FROM, type UpgradeId } from './upgrades';

/** Kid gates, then upgrade gates (#74): a cracked floor, a latch, a bat curtain, a wall-jump shaft. */
export type GateKind = 'vent' | 'cracked' | 'crate' | 'sluice' | 'brittle' | 'latch' | 'curtain' | 'shaft';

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
export const GATE_KID: Record<GateKind, KidId> = { vent: 'little', cracked: 'big', crate: 'big', sluice: 'big', brittle: 'big', latch: 'sling', curtain: 'garlic', shaft: 'little' };
/** The upgrade each upgrade gate needs (#74). */
export const GATE_UPGRADE: Partial<Record<GateKind, UpgradeId>> = { brittle: 'pound', latch: 'ricochet', curtain: 'linger', shaft: 'cling' };
/** The button an upgrade is done with, for its hint. */
const UPGRADE_PROMPT: Record<UpgradeId, { action: Action; label: string }> = {
  ricochet: { action: 'action', label: 'SHOOT THE WALL' },
  linger: { action: 'action', label: 'BOMB THE BATS' },
  pound: { action: 'down', label: 'IN THE AIR: POUND' },
  cling: { action: 'jump', label: 'OFF THE WALL: JUMP' },
};
const KID_NAME: Record<KidId, string> = { sling: 'CASEY', garlic: 'MO', big: 'BRUNO', little: 'PIP' };
const GATE_TEXT: Record<GateKind, string> = {
  vent: 'ONLY PIP FITS THROUGH VENTS.',
  cracked: 'BRUNO PUNCHES THROUGH CRACKED WALLS.',
  crate: 'BRUNO PUSHES CRATES. PIP CAN DOUBLE JUMP UP.',
  sluice: 'BRUNO CAN BREAK THE SLUICE GATE.',
  brittle: '',
  latch: '',
  curtain: '',
  shaft: '',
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

  constructor(
    private gates: Gate[],
    /** Upgrades the squad has (#74): an upgrade gate teaches its trick, or says who teaches it. */
    private upgrades: string[] = [],
  ) {
    this.waited = gates.map(() => 0);
  }

  /** Arriving at an upgrade gate with its upgrade: how to use it, straight away (once a night). */
  private teach(g: Gate, x: number, y: number, active: KidId): Hint | null {
    const up = GATE_UPGRADE[g.kind];
    if (!up || !this.upgrades.includes(up)) return null;
    const kid = UPGRADES[up].kid;
    const prompt = active === kid ? UPGRADE_PROMPT[up] : { action: 'swap' as Action, label: `SWAP TO ${KID_NAME[kid]}` };
    return this.once({ id: `upgrade:${up}`, prompt, text: UPGRADES[up].how, x, y });
  }

  private once(h: Hint): Hint | null {
    if (this.shown.has(h.id)) return null;
    this.shown.add(h.id);
    return h;
  }

  private gateHint(g: Gate, x: number, y: number): Hint {
    const kid = GATE_KID[g.kind];
    const up = GATE_UPGRADE[g.kind];
    // an upgrade gate before its upgrade: nothing gets past yet, so say who will teach it
    if (up && !this.upgrades.includes(up)) return { id: `gate:${g.kind}`, text: `NOT YET. ${KID_NAME[kid]} LEARNS ${UPGRADES[up].name} FROM ${UPGRADE_FROM[up]}.`, x, y };
    return { id: `gate:${g.kind}`, prompt: { action: 'swap', label: `SWAP TO ${KID_NAME[kid]}` }, text: GATE_TEXT[g.kind] || UPGRADES[up!].how, x, y };
  }
  /** Can the active kid get past this gate now? */
  private passes(g: Gate, active: KidId): boolean {
    const up = GATE_UPGRADE[g.kind];
    return GATE_KID[g.kind] === active && (!up || this.upgrades.includes(up));
  }

  /** The nearest gate within `r` px that the active kid can't pass. */
  private blockingGate(x: number, y: number, active: KidId, r: number): Gate | null {
    let best: Gate | null = null;
    let bd = r;
    for (const g of this.gates) {
      const d = Math.hypot(g.x - x, g.y - y);
      if (d <= bd && !this.passes(g, active)) [best, bd] = [g, d];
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
      const taught = this.teach(g, x, y, active);
      if (taught) return taught;
      if (this.passes(g, active)) {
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

const TILE_GATES = new Set(['vent', 'cracked', 'brittle', 'curtain']);
const OBJECT_GATES = new Set(['crate', 'sluice', 'latch', 'shaft']);

/** Gates from the map: vent, cracked, brittle and curtain tiles (adjacent tiles merge into one) plus crates, sluices, latches and shafts. */
export function findGates(tiles: { kind: string; x: number; y: number }[], objects: { type: string; x: number; y: number }[]): Gate[] {
  const gates: Gate[] = [];
  for (const t of tiles) {
    if (!TILE_GATES.has(t.kind)) continue;
    if (gates.some((g) => g.kind === t.kind && Math.hypot(g.x - t.x, g.y - t.y) <= 40)) continue;
    gates.push({ kind: t.kind as GateKind, x: t.x, y: t.y });
  }
  for (const o of objects) if (OBJECT_GATES.has(o.type)) gates.push({ kind: o.type as GateKind, x: o.x + 8, y: o.y + 8 });
  return gates;
}
