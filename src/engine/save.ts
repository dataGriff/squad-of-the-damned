/**
 * Save / continue (#7): versioned localStorage schema with migrations.
 * The store is injectable so tests run against a Map.
 */
import type { Bindings } from './input';

export interface Options {
  musicVolume: number;
  sfxVolume: number;
  crt: boolean;
  holdToJump: boolean;
  reducedFlash: boolean;
  touchControls: 'auto' | 'on' | 'off';
  /** Assist mode (#78): help that never blocks progress. */
  assist: Assist;
}

export interface Assist {
  /** Simulation speed during nights: 1, 0.85 or 0.7. */
  speed: number;
  /** Two more hearts in the shared pool. */
  extraHearts: boolean;
  /** Never run out of lives. */
  infiniteLives: boolean;
  /** The finale's countdown in seconds; 0 turns it off. */
  finaleTimer: number;
  /** Bosses need half as many hits. */
  halfBossHits: boolean;
  /** Short on-screen captions for sound cues. */
  captions: boolean;
  /** Hints when you seem stuck (#79). */
  hints: boolean;
}

export const DEFAULT_ASSIST: Assist = { speed: 1, extraHearts: false, infiniteLives: false, finaleTimer: 90, halfBossHits: false, captions: false, hints: true };

/** True when any assist option is away from its default. */
export function assistActive(a: Assist): boolean {
  return (Object.keys(DEFAULT_ASSIST) as (keyof Assist)[]).some((k) => k !== 'captions' && k !== 'hints' && a[k] !== DEFAULT_ASSIST[k]);
}

export interface SaveData {
  version: number;
  nightsCleared: number[];
  pages: string[];
  kidsUnlocked: string[];
  /** Last checkpoint reached per night: index of lamp object. */
  checkpoints: Record<string, number>;
  silver: number;
  options: Options;
  bindings?: Bindings;
  deaths: { night: string; x: number; y: number }[];
  giantAlly: boolean;
  gameComplete: boolean;
  /** Story chapters already shown (#57), so each plays once per save. */
  storySeen: string[];
  /** Squad upgrades earned from bosses (#74). */
  upgrades: string[];
  /** Keepsakes found behind upgrade gates (#74). */
  keepsakes: string[];
}

/** The upgrade each of the first four bosses gives (#74): kept here so a migration can grant it. */
export const UPGRADE_FOR_NIGHT: Record<number, string> = { 1: 'ricochet', 2: 'linger', 3: 'pound', 4: 'cling' };

export const SAVE_VERSION = 4;
export const SAVE_KEY = 'squad-of-the-damned';

export const DEFAULT_OPTIONS: Options = {
  musicVolume: 0.6,
  sfxVolume: 0.8,
  crt: false,
  holdToJump: false,
  reducedFlash: false,
  touchControls: 'auto',
  assist: { ...DEFAULT_ASSIST },
};

export function defaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    nightsCleared: [],
    pages: [],
    kidsUnlocked: ['sling', 'garlic', 'big', 'little'],
    checkpoints: {},
    silver: 5,
    options: { ...DEFAULT_OPTIONS, assist: { ...DEFAULT_ASSIST } },
    deaths: [],
    giantAlly: false,
    gameComplete: false,
    storySeen: [],
    upgrades: [],
    keepsakes: [],
  };
}

export interface KV {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
  removeItem(k: string): void;
}

/** Migrate older saves forward. Each step bumps `version` by one. */
export function migrate(raw: unknown): SaveData {
  const base = defaultSave();
  if (!raw || typeof raw !== 'object') return base;
  let data = raw as Partial<SaveData> & { version?: number };
  let v = data.version ?? 1;
  if (v < 2) {
    // v1 had no deaths / giantAlly / gameComplete
    data = { ...data, deaths: [], giantAlly: false, gameComplete: false };
    v = 2;
  }
  if (v < 3) {
    // v2 had no story screens; anyone with progress has effectively seen the intro
    data = { ...data, storySeen: (data.nightsCleared ?? []).length ? ['intro'] : [] };
    v = 3;
  }
  if (v < 4) {
    // v3 had no upgrades: grant the ones for nights already cleared (#74)
    const upgrades = (data.nightsCleared ?? []).map((n) => UPGRADE_FOR_NIGHT[n]).filter(Boolean);
    data = { ...data, upgrades, keepsakes: [] };
    v = 4;
  }
  return {
    ...base,
    ...data,
    version: SAVE_VERSION,
    options: { ...base.options, ...(data.options ?? {}), assist: { ...DEFAULT_ASSIST, ...(data.options?.assist ?? {}) } },
    nightsCleared: [...new Set(data.nightsCleared ?? [])],
    pages: [...new Set(data.pages ?? [])],
    storySeen: [...new Set(data.storySeen ?? [])],
    upgrades: [...new Set(data.upgrades ?? [])],
    keepsakes: [...new Set(data.keepsakes ?? [])],
  };
}

export class SaveStore {
  data: SaveData;
  constructor(private kv: KV | null = typeof localStorage !== 'undefined' ? localStorage : null, private key = SAVE_KEY) {
    this.data = this.load();
  }
  load(): SaveData {
    try {
      const raw = this.kv?.getItem(this.key);
      return migrate(raw ? JSON.parse(raw) : null);
    } catch {
      return defaultSave();
    }
  }
  save(): void {
    try {
      this.kv?.setItem(this.key, JSON.stringify(this.data));
    } catch {
      /* storage full or unavailable */
    }
  }
  reset(): void {
    this.data = defaultSave();
    this.kv?.removeItem(this.key);
  }
  /** Clearing a night also earns its upgrade, if it has one (#74). */
  clearNight(id: number): void {
    if (!this.data.nightsCleared.includes(id)) this.data.nightsCleared.push(id);
    const up = UPGRADE_FOR_NIGHT[id];
    if (up && !this.data.upgrades.includes(up)) this.data.upgrades.push(up);
    this.save();
  }
  hasUpgrade(id: string): boolean {
    return this.data.upgrades.includes(id);
  }
  addKeepsake(id: string): boolean {
    if (this.data.keepsakes.includes(id)) return false;
    this.data.keepsakes.push(id);
    this.save();
    return true;
  }
  addPage(id: string): boolean {
    if (this.data.pages.includes(id)) return false;
    this.data.pages.push(id);
    this.save();
    return true;
  }
  hasPage(id: string): boolean {
    return this.data.pages.includes(id);
  }
  recordDeath(night: string, x: number, y: number): void {
    this.data.deaths.push({ night, x: Math.round(x), y: Math.round(y) });
    if (this.data.deaths.length > 2000) this.data.deaths.splice(0, this.data.deaths.length - 2000);
    this.save();
  }
}
