import { describe, expect, it } from 'vitest';
import { TileMap, levelToTiled } from '../src/engine/tilemap';
import { reachability, unreachable } from '../src/game/levels/reach';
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
});
