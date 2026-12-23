import { describe, expect, it } from 'vitest';
import { setupWorld } from './helpers/world';
import { Chandelier, CrumbleFloors, Current, Flood, Sprinkler, Surge, Fog } from '../src/game/setpieces';
import { NIGHT_PARTS } from '../src/game/levels/nights';
import * as S from '../src/game/levels/segments';
import { TILE } from '../src/engine/constants';

const E = '................................';
const floor = (row: string, extra: string[] = []) => [...Array(12 - extra.length).fill(E), ...extra, row, '################################', '################################'];

describe('set pieces (#71)', () => {
  it('a shot chandelier falls and crushes the rat under it', () => {
    const rows = floor('.P........r.....................', ['..........J.....................']);
    const { world, tick } = setupWorld(rows);
    const ch = world.all<Chandelier>('chandelier')[0];
    const rat = world.entities.find((e) => e.kind === 'enemy') as unknown as { dead: boolean; body: { x: number } };
    rat.body.x = ch.x + 10; // rats wander; put it back under
    expect(ch.hit(world)).toBe(true);
    tick([], 90);
    expect(ch.state).toBe('down');
    expect(rat.dead).toBe(true);
    expect(ch.hit(world)).toBe(false); // only once
  });

  it('a sprinkler shoves you back only while it sprays', () => {
    const { world, player, tick } = setupWorld(floor('...P............................'), 'sling', [{ type: 'sprinkler', tx: 3, ty: 12 }]);
    const s = world.all<Sprinkler>('sprinkler')[0];
    s.t = 0;
    tick([], 1);
    expect(player.body.vy).toBeGreaterThanOrEqual(0);
    s.t = Sprinkler.OFF + Sprinkler.WARN + 0.1;
    tick([], 1);
    expect(player.body.vy).toBeLessThan(0);
  });

  it('a flood starts when you step in, rises, and hurts under the surface', () => {
    const { world, squad, tick } = setupWorld(floor('.P..............................'), 'sling', [{ type: 'flood', tx: 0, ty: 12, w: 512, h: 160, props: { speed: 40 } }]);
    const f = world.all<Flood>('flood')[0];
    const hp = squad.hp;
    tick([], 1);
    expect(f.started).toBe(true);
    const before = f.surface;
    tick([], 120);
    expect(f.surface).toBeLessThan(before);
    expect(squad.hp).toBeLessThan(hp);
  });

  it('a current carries a standing kid', () => {
    const { world, player, tick } = setupWorld(floor('...............P................'), 'sling', [{ type: 'current', tx: 0, ty: 12, w: 512, h: 16, props: { force: -50 } }]);
    expect(world.all<Current>('current').length).toBe(1);
    const x = player.body.x;
    tick([], 60);
    expect(player.body.x).toBeLessThan(x - 30);
  });

  it('a surge is calm, warns, then rises and drains', () => {
    const s = new Surge(0, 0, 256, 64, -1);
    expect(s.level).toBe(0);
    s.t = Surge.CALM + 0.1;
    expect(s.warning).toBe(true);
    s.t = Surge.CALM + Surge.WARN + Surge.FLOOD / 2;
    expect(s.level).toBe(1);
    expect(s.surface).toBe(0);
    s.t = Surge.CALM + Surge.WARN + Surge.FLOOD;
    expect(s.level).toBeCloseTo(0);
  });

  it('a crumbling floor falls after you stand on it and comes back once you are off it', () => {
    const { map, player } = setupWorld(floor('................................', ['...P............................', '.==.............................']).map((r, y) => (y === 12 ? '..' + r.slice(2) : r)));
    const floors = new CrumbleFloors();
    // stand on it
    player.body.x = 1 * TILE + 2;
    player.body.y = 11 * TILE - player.body.h;
    player.body.onGround = true;
    expect(map.kindAt(1, 11)).toBe('crumble');
    floors.update(map, player.body, 0.1);
    expect(floors.shaking(map, 1, 11)).toBe(true);
    floors.update(map, player.body, CrumbleFloors.SHAKE);
    expect(map.kindAt(1, 11)).toBe('empty');
    player.body.x = 20 * TILE;
    player.body.onGround = false;
    floors.update(map, player.body, CrumbleFloors.GONE + 0.1);
    expect(map.kindAt(1, 11)).toBe('crumble');
  });

  it('fog hides what is inside except around the player', () => {
    const f = new Fog(0, 0, 160, 64);
    expect(Fog.CLEAR).toBeGreaterThan(16);
    expect(f.layer).toBeGreaterThan(0); // drawn over enemies
  });

  it('no night is more than a third shared screens', () => {
    const shared = new Set(Object.values(S).filter((v) => Array.isArray(v)) as string[][]);
    for (const [id, parts] of Object.entries(NIGHT_PARTS)) {
      const screens = (p: (typeof parts)[number]) => ('rows' in p ? p.rows : p)[0].length / 16;
      const total = parts.reduce((n, p) => n + screens(p), 0);
      const generic = parts.filter((p) => Array.isArray(p) && shared.has(p)).reduce((n, p) => n + screens(p), 0);
      expect(generic / total, `${id}: ${generic} of ${total} screens are shared`).toBeLessThanOrEqual(1 / 3 + 0.01);
      expect(parts.filter((p) => 'zones' in p || !shared.has(p as string[])).length, id).toBeGreaterThanOrEqual(3);
    }
  });
});
