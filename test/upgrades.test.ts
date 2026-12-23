import { describe, expect, it } from 'vitest';
import { setupWorld } from './helpers/world';
import { SAVE_VERSION, SaveStore, migrate, type KV } from '../src/engine/save';
import { TileMap, levelToTiled } from '../src/engine/tilemap';
import { StunCloud } from '../src/game/projectiles';
import { BatCurtain, Latch } from '../src/game/gates';
import { unreachable, objectCell } from '../src/game/levels/reach';
import { ALL_LEVELS } from '../src/game/levels/nights';
import * as P from '../src/game/levels/setpieces';
import { KEEPSAKES, UPGRADES, UPGRADE_ORDER, kidUpgrades, type UpgradeId } from '../src/game/upgrades';
import { HintTracker, findGates, GATE_WAIT } from '../src/game/hints';
import { CHAPTERS } from '../src/game/story';
import type { Action } from '../src/engine/input';
import type { KidId } from '../src/game/squad';

function mem(): KV {
  const m = new Map<string, string>();
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
}

/** A gate screen with the player put at (x, y). */
function screen(piece: P.Piece, x: number, y: number, kid: KidId, upgrades: UpgradeId[] = []) {
  const rows = piece.rows.map((r, ry) => (ry === y ? r.slice(0, x) + 'P' + r.slice(x + 1) : r));
  const objects = piece.zones.map((z) => ({ ...z }));
  const env = setupWorld(rows, kid, objects);
  env.world.save.data.upgrades.push(...upgrades);
  return env;
}

/** Tap a button: press for a frame, then let go. */
const tap = (tick: (h?: Action[], n?: number) => void, a: Action, held: Action[] = []) => {
  tick([...held, a], 1);
  tick(held, 1);
};

describe('squad upgrades (#74)', () => {
  it('beating the first four bosses earns one upgrade each, one per kid', () => {
    const save = new SaveStore(mem());
    expect(save.data.upgrades).toEqual([]);
    for (const n of [1, 2, 3, 4, 5]) save.clearNight(n);
    expect(save.data.upgrades).toEqual(['ricochet', 'linger', 'pound', 'cling']);
    expect(new Set(UPGRADE_ORDER.map((u) => UPGRADES[u].kid)).size).toBe(4);
    expect(kidUpgrades('big', save.data.upgrades).map((u) => u.id)).toEqual(['pound']);
  });

  it('a v3 save migrates to v4 with the upgrades for the nights it has cleared', () => {
    const d = migrate({ version: 3, nightsCleared: [1, 3, 5], pages: ['bat'], storySeen: ['intro'] });
    expect(d.version).toBe(SAVE_VERSION);
    expect(d.upgrades).toEqual(['ricochet', 'pound']);
    expect(d.keepsakes).toEqual([]);
    expect(migrate({ version: 3, nightsCleared: [] }).upgrades).toEqual([]);
    // and keeps them across a save and load
    const kv = mem();
    const a = new SaveStore(kv);
    a.clearNight(2);
    a.addKeepsake('locket');
    expect(new SaveStore(kv).data).toMatchObject({ upgrades: ['linger'], keepsakes: ['locket'] });
  });

  it("Casey's ricochet: a shot that bounces back off the wall lifts the latch; nothing else does", () => {
    for (const [ups, aim, opens] of [
      [[], 'left', false], // into the wall: no bounce, nothing
      [['ricochet'], 'right', false], // off the bars: it comes back at the latch's face
      [['ricochet'], 'left', true], // off the wall behind it
    ] as [UpgradeId[], Action, boolean][]) {
      const { world, tick, map } = screen(P.MN_LATCH, 4, 12, 'sling', ups);
      tick([aim], 2);
      tap(tick, 'action');
      tick([], 90);
      expect(world.find<Latch>('latch')!.open, `${ups} ${aim}`).toBe(opens);
      expect(map.kindAt(8, 11) === 'gate', `${ups} ${aim}`).toBe(!opens);
    }
  });

  it("Mo's lingering cloud: the bats part long enough to walk through; a plain cloud doesn't", () => {
    for (const linger of [false, true]) {
      const { world, tick, player } = screen(P.GY_CURTAIN, 3, 12, 'garlic', linger ? ['linger'] : []);
      const curtain = world.entities.find((e): e is BatCurtain => e instanceof BatCurtain)!;
      tick(['right'], 2);
      tap(tick, 'action');
      for (let i = 0; i < 120 && !curtain.open; i++) tick([], 1);
      expect(curtain.open).toBe(true);
      expect(world.entities.find((e): e is StunCloud => e instanceof StunCloud)!.life).toBeGreaterThan(linger ? 1.5 : 0);
      tick(['right'], 150);
      const through = player.x >= curtain.x + curtain.w;
      expect(through, `linger ${linger}`).toBe(linger);
      expect(curtain.open).toBe(false); // the bats are back either way
    }
  });

  it("Bruno's ground pound breaks a cracked floor and drops him through; without it, down does nothing", () => {
    for (const pound of [false, true]) {
      const { tick, player, map } = screen(P.MN_CELLAR, 7, 10, 'big', pound ? ['pound'] : []);
      tick(['jump'], 10);
      tap(tick, 'down');
      tick([], 60);
      const feet = Math.floor((player.y + player.h - 1) / 16);
      expect(feet, `pound ${pound}`).toBe(pound ? 13 : 10);
      expect(map.kindAt(7, 11) === 'brittle').toBe(!pound);
    }
  });

  it("Pip's wall jump climbs a two-wide shaft; without it he can't get off the ground", () => {
    for (const cling of [false, true]) {
      const { tick, player } = screen(P.GY_SHAFT, 7, 12, 'little', cling ? ['cling'] : []);
      let dir: 1 | -1 = 1;
      let top = player.y + player.h;
      const hold = (): Action => (dir > 0 ? 'right' : 'left');
      tick([hold(), 'jump'], 14);
      for (let i = 0; i < 500; i++) {
        if (player.cling) {
          dir = dir > 0 ? -1 : 1;
          tick([], 1);
          tick([hold(), 'jump'], 14);
        } else tick([hold()], 1);
        top = Math.min(top, player.y + player.h);
      }
      // the alcove's floor is row 4
      if (cling) expect(top).toBeLessThanOrEqual(4 * 16);
      else expect(top).toBeGreaterThan(9 * 16);
    }
  });

  describe('every keepsake sits behind its upgrade gate', () => {
    const levels = ALL_LEVELS.map((src) => ({ src, map: new TileMap(levelToTiled(src)) }));
    const found = levels.flatMap(({ src, map }) => map.objectsOfType('keepsake').map((o) => ({ src, map, o, id: String(o.props.id) })));

    it('each keepsake is in the night the table says, once', () => {
      expect(found.map((f) => f.id).sort()).toEqual(Object.keys(KEEPSAKES).sort());
      for (const f of found) expect(f.src.id).toBe(`night${KEEPSAKES[f.id].night}`);
    });

    it('each upgrade gates at least one keepsake, in its own night or an earlier one', () => {
      for (const u of UPGRADE_ORDER) {
        const gated = Object.values(KEEPSAKES).filter((k) => k.gate === u);
        expect(gated.length, u).toBeGreaterThan(0);
        expect(Math.min(...gated.map((k) => k.night)), u).toBeLessThanOrEqual(UPGRADES[u].night);
      }
    });

    for (const id of Object.keys(KEEPSAKES))
      it(`${id}: out of reach without ${KEEPSAKES[id].gate}, even with every other upgrade; in reach with it`, () => {
        const f = found.find((x) => x.id === id)!;
        const [x, y] = objectCell(f.o);
        const label = `keepsake at tile ${x},${y}`;
        const others = UPGRADE_ORDER.filter((u) => u !== KEEPSAKES[id].gate);
        expect(unreachable(f.map, ['keepsake'], others)).toContain(label);
        expect(unreachable(f.map, ['keepsake'], [...UPGRADE_ORDER])).not.toContain(label);
      });

    it('the nights can still be finished with no upgrades at all', () => {
      for (const { src, map } of levels) expect(unreachable(map, ['page', 'lamp', 'exit']), src.id).toEqual([]);
    });
  });

  it('gates teach their trick once you have it, and say who teaches it until then', () => {
    const map = new TileMap(levelToTiled({ id: 't', theme: 'mansion', rows: P.MN_CELLAR.rows, objects: P.MN_CELLAR.zones }));
    const tiles: { kind: string; x: number; y: number }[] = [];
    for (let ty = 0; ty < map.height; ty++) for (let tx = 0; tx < map.width; tx++) tiles.push({ kind: map.kindAt(tx, ty), x: tx * 16 + 8, y: ty * 16 + 8 });
    const gates = findGates(tiles, map.objects);
    const g = gates.find((x) => x.kind === 'brittle')!;
    expect(g).toBeDefined();
    // before: nothing at first, then after a long wait, who will teach it
    const before = new HintTracker(gates, []);
    expect(before.tick(1, g.x, g.y - 24, 'big')).toBeNull();
    const later = before.tick(GATE_WAIT, g.x, g.y - 24, 'big');
    expect(later?.text).toBe('NOT YET. BRUNO LEARNS GROUND POUND FROM THE WOLFMAN.');
    // after: straight away, how to do it (swap first if it's someone else's trick)
    const after = new HintTracker(gates, ['pound']);
    const h = after.tick(0.1, g.x, g.y - 24, 'sling');
    expect(h?.text).toBe(UPGRADES.pound.how);
    expect(h?.prompt?.label).toBe('SWAP TO BRUNO');
    expect(after.tick(0.1, g.x, g.y - 24, 'big')).toBeNull(); // once a night
  });

  it('a story beat introduces each upgrade after its night', () => {
    for (const u of UPGRADE_ORDER) {
      const ch = CHAPTERS[`after-night${UPGRADES[u].night}`];
      expect(ch.panels.length, u).toBeGreaterThanOrEqual(2);
      expect(ch.panels.at(-1)!.text, u).toContain('NEW TRICK');
    }
  });
});
