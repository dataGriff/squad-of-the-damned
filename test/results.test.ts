import { describe, expect, it } from 'vitest';
import { SAVE_KEY, SAVE_VERSION, SaveStore, bestOf, migrate, type KV } from '../src/engine/save';
import { InputState } from '../src/engine/input';
import { TileMap, levelToTiled } from '../src/engine/tilemap';
import { NIGHTS } from '../src/game/levels/nights';
import { objectCell, reachability } from '../src/game/levels/reach';
import { CARDS, nightCards } from '../src/game/cards';
import { clockTime, parTime, rankFor, rankPoints, type RunResult } from '../src/game/results';
import { completion, slotLine } from '../src/game/progress';
import { Game, type Scene } from '../src/game/scenes/scene';
import { ResultsScene } from '../src/game/scenes/results';

function mem(): KV & { m: Map<string, string> } {
  const m = new Map<string, string>();
  return { m, getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

const run = (over: Partial<RunResult> = {}): RunResult => ({
  time: 100,
  deaths: 0,
  pages: { found: 2, total: 2 },
  cards: { found: 3, total: 3 },
  silver: 4,
  assist: false,
  ...over,
});

describe('monster cards (#75)', () => {
  it('three per night, each placed once in its own night', () => {
    for (const n of NIGHTS) {
      const ids = nightCards(n.number);
      expect(ids.length, n.id).toBe(3);
      const placed = new TileMap(levelToTiled(n.source)).objectsOfType('card').map((o) => String(o.props.id));
      expect(placed.sort(), n.id).toEqual([...ids].sort());
    }
  });

  it('each is off in a corner you can reach; the ones behind an upgrade need it', () => {
    const ALL = ['ricochet', 'linger', 'pound', 'cling'];
    for (const n of NIGHTS) {
      const m = new TileMap(levelToTiled(n.source));
      const without = reachability(m, undefined, []);
      for (const o of m.objectsOfType('card')) {
        const id = String(o.props.id);
        const [x, y] = objectCell(o);
        const near = (r: ReturnType<typeof reachability>) => [-1, 0, 1].some((dx) => [0, 1, 2, -1].some((dy) => r.can(x + dx, y + dy)));
        const needs = CARDS[id].needs;
        expect(near(reachability(m, undefined, needs ? [needs] : [])), `${id} with what it needs`).toBe(true);
        expect(near(without), `${id} without upgrades`).toBe(!needs);
        if (needs) expect(near(reachability(m, undefined, ALL.filter((u) => u !== needs))), `${id} needs ${needs}`).toBe(false);
      }
    }
    expect(Object.values(CARDS).filter((c) => c.needs).length).toBeGreaterThanOrEqual(2);
  });
});

describe('ranks (#75)', () => {
  const par = 120;
  it('a clean, quick, complete run is S; a slow messy one is D', () => {
    expect(rankFor(run(), par)).toBe('S');
    expect(rankFor(run({ time: 500, deaths: 9, cards: { found: 0, total: 3 }, pages: { found: 0, total: 2 } }), par)).toBe('D');
  });
  it('points: two each for time, deaths and cards, one for pages', () => {
    expect(rankPoints(run(), par)).toBe(7);
    expect(rankPoints(run({ time: 150 }), par)).toBe(6); // under 1.5 x par
    expect(rankPoints(run({ time: 180 }), par)).toBe(5);
    expect(rankPoints(run({ deaths: 2 }), par)).toBe(6);
    expect(rankPoints(run({ deaths: 3 }), par)).toBe(5);
    expect(rankPoints(run({ cards: { found: 1, total: 3 } }), par)).toBe(6);
    expect(rankPoints(run({ pages: { found: 1, total: 2 } }), par)).toBe(6);
    expect(rankFor(run({ time: 180 }), par)).toBe('A');
    expect(rankFor(run({ time: 180, deaths: 3 }), par)).toBe('B');
    expect(rankFor(run({ time: 180, deaths: 3, cards: { found: 0, total: 3 } }), par)).toBe('C');
  });
  it('par follows a night\'s length, and times read as a clock', () => {
    expect(parTime(200)).toBe(160);
    expect(clockTime(75)).toBe('1:15');
    expect(clockTime(3723)).toBe('1:02:03');
  });
  it('the best result keeps the best of each', () => {
    expect(bestOf({ rank: 'B', time: 200, cards: 1 }, { rank: 'C', time: 150, cards: 2 })).toEqual({ rank: 'B', time: 150, cards: 2 });
    const s = new SaveStore(mem());
    expect(s.recordResult('night1', { rank: 'B', time: 200, cards: 1 })).toBe(true);
    expect(s.recordResult('night1', { rank: 'C', time: 300, cards: 0 })).toBe(false);
    expect(s.recordResult('night1', { rank: 'A', time: 300, cards: 0 })).toBe(true);
    expect(s.data.results.night1).toEqual({ rank: 'A', time: 200, cards: 1 });
  });
  it('the results screen ranks the run and records it', () => {
    const save = new SaveStore(null);
    const game = { save, input: new InputState() } as unknown as Game;
    const sc = new ResultsScene(game, NIGHTS[0], run({ deaths: 3 }), 120, () => {});
    expect(sc.rank).toBe('A');
    expect(sc.improved).toBe(true);
    expect(save.data.results.night1.rank).toBe('A');
  });
});

describe('save slots (#75)', () => {
  it('a pre-slot save moves to slot 1 and migrates to v5', () => {
    const kv = mem();
    kv.setItem(SAVE_KEY, JSON.stringify({ version: 4, nightsCleared: [1, 2], pages: ['vampire'], upgrades: ['ricochet', 'linger'], keepsakes: [] }));
    const s = new SaveStore(kv);
    expect(s.slot).toBe(1);
    expect(s.data.version).toBe(SAVE_VERSION);
    expect(s.data.nightsCleared).toEqual([1, 2]);
    expect(s.data).toMatchObject({ cards: [], results: {}, playtime: 0 });
    expect(kv.getItem(SAVE_KEY)).toBeNull();
    expect(kv.getItem(`${SAVE_KEY}:1`)).not.toBeNull();
    // and only once: it doesn't come back over slot 1
    expect(new SaveStore(kv).data.nightsCleared).toEqual([1, 2]);
  });

  it('v4 saves gain cards, results and playtime', () => {
    expect(migrate({ version: 4, nightsCleared: [3] })).toMatchObject({ version: SAVE_VERSION, cards: [], results: {}, playtime: 0, nightsCleared: [3] });
  });

  it('three slots are independent, and the last one played is remembered', () => {
    const kv = mem();
    const s = new SaveStore(kv);
    s.data.options.musicVolume = 0.2;
    s.clearNight(1);
    s.useSlot(2);
    expect(s.data.nightsCleared).toEqual([]);
    expect(s.data.options.musicVolume).toBe(0.2); // a new slot keeps your options
    s.addCard('card-ghost');
    s.useSlot(3);
    expect(s.peek(3)).toBeNull();
    expect(s.peek(1)?.nightsCleared).toEqual([1]);
    expect(s.peek(2)?.cards).toEqual(['card-ghost']);
    s.useSlot(2);
    const again = new SaveStore(kv);
    expect(again.slot).toBe(2);
    expect(again.data.cards).toEqual(['card-ghost']);
  });

  it('erasing a slot empties it and leaves the others', () => {
    const kv = mem();
    const s = new SaveStore(kv);
    s.clearNight(1);
    s.useSlot(2);
    s.clearNight(2);
    s.erase(1);
    expect(s.peek(1)).toBeNull();
    expect(s.data.nightsCleared).toEqual([2]);
    s.erase(2);
    expect(s.data.nightsCleared).toEqual([]);
    expect(s.peek(2)).toBeNull();
  });

  it('each slot shows nights cleared, completion and playtime', () => {
    expect(slotLine(null)).toBe('EMPTY');
    const s = new SaveStore(mem());
    expect(completion(s.data)).toBe(0);
    s.clearNight(1);
    s.addPage('vampire');
    s.addCard('card-count');
    s.data.playtime = 754;
    expect(completion(s.data)).toBeGreaterThan(0);
    expect(slotLine(s.data)).toMatch(new RegExp(`^1/${NIGHTS.length} +\\d+% +12:34$`));
    s.data.nightsCleared = [1, 2, 3, 4, 5];
    s.data.gameComplete = true;
    s.data.pages = ['vampire', 'giant', 'wolfman', 'mummy', 'gill'];
    s.data.cards = Object.keys(CARDS);
    s.data.keepsakes = ['candlestick', 'cufflink', 'locket', 'button'];
    expect(completion(s.data)).toBeLessThan(100); // the field-notes pages are still out there
  });

  it('playtime runs in play, not on the title screen', () => {
    const save = new SaveStore(null);
    const game = Object.assign(Object.create(Game.prototype), { stack: [] as Scene[], idle: 0, input: new InputState(), input2: new InputState(), save }) as Game;
    const scene = (playtime?: boolean): Scene => ({ playtime, update() {}, draw() {} });
    game.stack.push(scene(false));
    game.update(1);
    expect(save.data.playtime).toBe(0);
    game.stack = [scene()];
    game.update(1);
    game.update(0.5);
    expect(save.data.playtime).toBe(1.5);
  });
});
