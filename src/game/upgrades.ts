/**
 * Squad upgrades (#74). Each of the first four bosses teaches one kid a new
 * trick, and each trick opens a gate in a night that is already cleared:
 * Metroidvania-lite, a reason to go back.
 */
import { UPGRADE_FOR_NIGHT } from '../engine/save';
import type { KidId } from './squad';

export type UpgradeId = 'ricochet' | 'linger' | 'pound' | 'cling';

export interface Upgrade {
  id: UpgradeId;
  kid: KidId;
  /** The night whose boss gives it. */
  night: number;
  name: string;
  /** What it does, for the squad screen. */
  blurb: string;
  /** How to do it, for hints at its gates. */
  how: string;
}

export const UPGRADES: Record<UpgradeId, Upgrade> = {
  ricochet: { id: 'ricochet', kid: 'sling', night: 1, name: 'RICOCHET', blurb: 'SHOTS BOUNCE ONCE OFF WALLS.', how: 'CASEY: SHOOT THE WALL BEHIND IT. THE SHOT BOUNCES BACK.' },
  linger: { id: 'linger', kid: 'garlic', night: 2, name: 'LINGERING CLOUD', blurb: 'GARLIC HANGS IN THE AIR FOR 2 SECONDS.', how: 'MO: BOMB THE BATS, THEN WALK THROUGH WHILE THE CLOUD HANGS.' },
  pound: { id: 'pound', kid: 'big', night: 3, name: 'GROUND POUND', blurb: 'PRESS DOWN IN THE AIR. BREAKS CRACKED FLOORS.', how: 'BRUNO: JUMP, THEN PRESS DOWN TO SMASH THE FLOOR.' },
  cling: { id: 'cling', kid: 'little', night: 4, name: 'WALL JUMP', blurb: 'CLINGS TO WALLS AND JUMPS OFF THEM.', how: 'PIP: HOLD TOWARDS A WALL IN THE AIR, THEN JUMP OFF IT.' },
};

export const UPGRADE_ORDER: UpgradeId[] = ['ricochet', 'linger', 'pound', 'cling'];

/** Who teaches it, for "not yet" hints. */
export const UPGRADE_FROM: Record<UpgradeId, string> = { ricochet: 'THE COUNT', linger: 'THE GIANT', pound: 'THE WOLFMAN', cling: 'THE MUMMY' };

/** Keepsakes behind the upgrade gates, by id, with the night they're in and the upgrade that opens the way. */
export const KEEPSAKES: Record<string, { name: string; night: number; gate: UpgradeId }> = {
  candlestick: { name: 'A SILVER CANDLESTICK', night: 1, gate: 'pound' },
  cufflink: { name: "THE COUNT'S CUFFLINK", night: 1, gate: 'ricochet' },
  locket: { name: "A GHOST'S LOCKET", night: 2, gate: 'linger' },
  button: { name: "THE GIANT'S BUTTON", night: 2, gate: 'cling' },
};

// the save's night → upgrade table and this one must agree
for (const u of UPGRADE_ORDER) if (UPGRADE_FOR_NIGHT[UPGRADES[u].night] !== u) throw new Error(`upgrade ${u} is not night ${UPGRADES[u].night}'s`);

/** The upgrades a kid has from a list of earned ones. */
export function kidUpgrades(kid: KidId, earned: string[]): Upgrade[] {
  return UPGRADE_ORDER.filter((u) => UPGRADES[u].kid === kid && earned.includes(u)).map((u) => UPGRADES[u]);
}
