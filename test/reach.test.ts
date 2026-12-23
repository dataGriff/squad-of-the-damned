import { describe, expect, it } from 'vitest';
import { TileMap, levelToTiled } from '../src/engine/tilemap';
import { JUMP, reachability, unreachable } from '../src/game/levels/reach';
import { setupWorld } from './helpers/world';
import { ALL_LEVELS } from '../src/game/levels/nights';

const map = (rows: string[]) => new TileMap(levelToTiled({ id: 't', theme: 'suburb', rows }));
const pad = (rows: string[]) => [...Array(15 - rows.length).fill('.'.repeat(rows[0].length)), ...rows];

describe('level reachability (#71)', () => {
  it('jumps two tiles up but not five', () => {
    const two = map(pad(['..........M.', '.........###', '.P.......###', '############']));
    expect(unreachable(two, ['page'])).toEqual([]);
    const five = map(pad(['..........M.', '.........###', '.........###', '.........###', '.........###', '.P.......###', '############']));
    // Pip's double jump reaches four; five tiles is nobody
    expect(unreachable(five, ['page'])).toEqual(['page at tile 10,8']);
  });

  it('a vent lets only Pip through, and Pip is enough', () => {
    const vent = map(pad(['....#....', '....#....', '.P..v..M.', '#########']));
    expect(unreachable(vent, ['page'])).toEqual([]);
    expect(reachability(vent, ['sling', 'garlic', 'big']).can(7, 13)).toBe(false);
  });

  it('ladders climb, spikes are not floors, gaps have a limit', () => {
    const ladder = map(pad(['.....M...', '....###..', '...H.....', '...H.....', '...H.....', '...H.....', '.P.H.....', '#########']));
    expect(unreachable(ladder, ['page'])).toEqual([]);
    const gap = map(pad(['.P.........M.', '###.......###']));
    expect(unreachable(gap, ['page'])).toEqual(['page at tile 11,13']);
  });

  it('every level gets to its pages, lamps, exit and arena', () => {
    for (const src of ALL_LEVELS) {
      const m = new TileMap(levelToTiled(src));
      expect(unreachable(m, ['page', 'lamp', 'exit', 'arena']), src.id).toEqual([]);
    }
  });

  it("its jump heights match the real physics (each kid's best jump, double jump included)", () => {
    const E = '................................';
    const G = '################################';
    for (const kid of ['sling', 'garlic', 'big', 'little'] as const) {
      let best = 0;
      for (let hold = 5; hold < 40; hold += 2) {
        const { player, tick } = setupWorld([...Array(12).fill(E), '.P..............................', G, G], kid);
        const y0 = player.body.y;
        let top = y0;
        for (let i = 0; i < hold; i++) {
          tick(['jump'], 1);
          top = Math.min(top, player.body.y);
        }
        tick([], 1);
        for (let i = 0; i < 50; i++) {
          tick(['jump'], 1);
          top = Math.min(top, player.body.y);
        }
        best = Math.max(best, y0 - top);
      }
      // the checker's rise (in tiles) must be reachable, and the next tile up must not be
      expect(best, kid).toBeGreaterThanOrEqual(JUMP[kid].rise * 16);
      expect(best, kid).toBeLessThan((JUMP[kid].rise + 1) * 16);
    }
  });
});
