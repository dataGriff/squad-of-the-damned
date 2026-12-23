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
  /** Two-player co-op (#77): player two on the right half of the keyboard, or on the second gamepad. */
  coop: Coop;
  /** Assist mode (#78): help that never blocks progress. */
  assist: Assist;
}

export type Coop = 'off' | 'keys' | 'pad';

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
  /** Player two's keys (#77), if remapped. */
  bindings2?: Bindings;
  deaths: { night: string; x: number; y: number }[];
  giantAlly: boolean;
  gameComplete: boolean;
  /** Story chapters already shown (#57), so each plays once per save. */
  storySeen: string[];
  /** Squad upgrades earned from bosses (#74). */
  upgrades: string[];
  /** Keepsakes found behind upgrade gates (#74). */
  keepsakes: string[];
  /** Monster trading cards found, three per night (#75). */
  cards: string[];
  /** Each night's best result (#75), by night id. */
  results: Record<string, NightBest>;
  /** Seconds played in this slot (#75). */
  playtime: number;
  /** Post-game records (#82). */
  records: Records;
}

/** Best times in the post-game modes (#82), in seconds. */
export interface Records {
  /** The whole boss rush, or null if never finished. */
  bossRush: number | null;
  /** Time attack, by night id. */
  timeAttack: Record<string, number>;
  /** Nights beaten in midnight mode, best time by night id. */
  midnight: Record<string, number>;
}

/** Keep the better (lower) time under `key`. True if it's a new record. */
export function bestTime(table: Record<string, number>, key: string, time: number): boolean {
  if (key in table && table[key] <= time) return false;
  table[key] = time;
  return true;
}

/** A night's best showing (#75): each field is the best seen, not necessarily from one run. */
export interface NightBest {
  rank: string;
  time: number;
  cards: number;
}

/** Ranks from best to worst (#75). */
export const RANKS = ['S', 'A', 'B', 'C', 'D'];

/** The upgrade each of the first four bosses gives (#74): kept here so a migration can grant it. */
export const UPGRADE_FOR_NIGHT: Record<number, string> = { 1: 'ricochet', 2: 'linger', 3: 'pound', 4: 'cling' };

export const SAVE_VERSION = 6;
/** Save slots on the title screen (#75). */
export const SLOTS = 3;
export const SAVE_KEY = 'squad-of-the-damned';

export const DEFAULT_OPTIONS: Options = {
  musicVolume: 0.6,
  sfxVolume: 0.8,
  crt: false,
  holdToJump: false,
  reducedFlash: false,
  touchControls: 'auto',
  coop: 'off',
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
    cards: [],
    results: {},
    playtime: 0,
    records: { bossRush: null, timeAttack: {}, midnight: {} },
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
  if (v < 5) {
    // v4 had no cards, results or playtime (#75)
    data = { ...data, cards: [], results: {}, playtime: 0 };
    v = 5;
  }
  if (v < 6) {
    // v5 had no post-game records (#82)
    data = { ...data, records: { bossRush: null, timeAttack: {}, midnight: {} } };
    v = 6;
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
    cards: [...new Set(data.cards ?? [])],
    results: { ...(data.results ?? {}) },
  };
}

/** Keep the better of two results, field by field (#75). */
export function bestOf(a: NightBest | undefined, b: NightBest): NightBest {
  if (!a) return { ...b };
  return {
    rank: RANKS.indexOf(b.rank) < RANKS.indexOf(a.rank) ? b.rank : a.rank,
    time: Math.min(a.time, b.time),
    cards: Math.max(a.cards, b.cards),
  };
}

/**
 * The save, in one of three slots (#75). Each slot is its own key
 * (`squad-of-the-damned:1`...); `squad-of-the-damned:slot` remembers which
 * was played last. A save from before slots (under the bare key) moves to slot 1.
 */
export class SaveStore {
  data: SaveData;
  /** The slot in play, 1 to SLOTS. */
  slot = 1;
  constructor(private kv: KV | null = typeof localStorage !== 'undefined' ? localStorage : null, private base = SAVE_KEY) {
    this.moveLegacy();
    const last = Number(this.kv?.getItem(`${this.base}:slot`));
    this.slot = last >= 1 && last <= SLOTS ? last : 1;
    this.data = this.load();
  }
  private get key(): string {
    return SaveStore.keyFor(this.base, this.slot);
  }
  static keyFor(base: string, slot: number): string {
    return `${base}:${slot}`;
  }
  /** A save from before slots goes into slot 1, once. */
  private moveLegacy(): void {
    const old = this.kv?.getItem(this.base);
    if (old == null) return;
    if (this.kv?.getItem(SaveStore.keyFor(this.base, 1)) == null) this.kv?.setItem(SaveStore.keyFor(this.base, 1), old);
    this.kv?.removeItem(this.base);
  }
  load(slot = this.slot): SaveData {
    try {
      const raw = this.kv?.getItem(SaveStore.keyFor(this.base, slot));
      return migrate(raw ? JSON.parse(raw) : null);
    } catch {
      return defaultSave();
    }
  }
  /** A slot's save without switching to it, or null if it's empty. */
  peek(slot: number): SaveData | null {
    if (slot === this.slot && this.used(slot)) return this.data;
    return this.used(slot) ? this.load(slot) : null;
  }
  used(slot: number): boolean {
    return this.kv?.getItem(SaveStore.keyFor(this.base, slot)) != null || (slot === this.slot && this.dirty);
  }
  /** True once the slot in play has been written in this session (for a store with no storage). */
  private dirty = false;
  /** Play in another slot. An empty slot starts fresh, keeping the options and controls you have now. */
  useSlot(slot: number): void {
    if (slot !== this.slot && this.dirty) this.save();
    const { options, bindings } = this.data;
    this.slot = slot;
    this.dirty = false;
    try {
      this.kv?.setItem(`${this.base}:slot`, String(slot));
    } catch {
      /* storage unavailable */
    }
    this.data = this.used(slot) ? this.load(slot) : { ...defaultSave(), options, bindings };
  }
  /** Empty a slot. Erasing the slot in play starts it fresh, with the same options. */
  erase(slot: number): void {
    this.kv?.removeItem(SaveStore.keyFor(this.base, slot));
    if (slot === this.slot) {
      const { options, bindings } = this.data;
      this.data = { ...defaultSave(), options, bindings };
      this.dirty = false;
    }
  }
  save(): void {
    this.dirty = true;
    try {
      this.kv?.setItem(this.key, JSON.stringify(this.data));
    } catch {
      /* storage full or unavailable */
    }
  }
  reset(): void {
    this.data = defaultSave();
    this.dirty = false;
    this.kv?.removeItem(this.key);
  }
  /** A card found (#75). */
  addCard(id: string): boolean {
    if (this.data.cards.includes(id)) return false;
    this.data.cards.push(id);
    this.save();
    return true;
  }
  /** Record a night's result, keeping the best (#75). Returns true if anything improved. */
  recordResult(night: string, r: NightBest): boolean {
    const before = this.data.results[night];
    const best = bestOf(before, r);
    this.data.results[night] = best;
    this.save();
    return !before || best.rank !== before.rank || best.time !== before.time || best.cards !== before.cards;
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
