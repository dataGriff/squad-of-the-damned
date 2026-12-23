import { describe, expect, it } from 'vitest';
import { setupWorld } from './helpers/world';
import { spawnBoss } from '../src/game/bosses';
import { InvisibleMan } from '../src/game/bosses/invisible';
import { Guest } from '../src/game/enemies/signature';
import { Suitcase } from '../src/game/enemies/fodder';
import { StunCloud } from '../src/game/projectiles';
import { Decoy, Fountain, PRINT_LIFE } from '../src/game/hotel';
import { Seal } from '../src/game/objects';
import { TileMap, levelToTiled } from '../src/engine/tilemap';
import { NIGHT_BY_ID } from '../src/game/levels/nights';
import { CARDS, nightCards } from '../src/game/cards';
import { PAGE_BY_ID } from '../src/game/manual';
import { SONGS } from '../src/game/music';
import { CHAPTERS, CHAPTER_ORDER } from '../src/game/story';
import * as S from '../src/game/levels/segments';

const E = '................................';
const floor = (row: string) => [...Array(12).fill(E), row, '################################', '################################'];

/** The lobby arena with the boss spawned, the intro skipped. */
function lobby(page = true) {
  const rows = S.ARENA_INVISIBLE.map((r, y) => (y === 12 ? 'P' + r.slice(1) : r));
  const env = setupWorld(rows, 'garlic');
  const o = env.map.objectsOfType('boss')[0];
  const boss = spawnBoss('invisible', o.x, o.y + o.h) as InvisibleMan;
  boss.arenaX = 0;
  boss.arenaW = 256;
  boss.introTime = 0;
  env.world.add(boss);
  env.world.bossActive = 'invisible';
  if (page) env.world.save.data.pages.push('invisible');
  env.player.invuln = 1e9;
  env.tick([], 1);
  return { ...env, boss };
}
/** Mo's garlic: a stun cloud right on him. */
const flour = (world: ReturnType<typeof lobby>['world'], boss: InvisibleMan) => world.add(new StunCloud(boss.centerX, boss.centerY));

describe('Night 6: the hotel on Hill St (#80)', () => {
  it('is a whole night: its page, music, story, cards and both new creatures', () => {
    const n = NIGHT_BY_ID.night6;
    expect(n.number).toBe(6);
    expect(n.boss).toBe('invisible');
    expect(SONGS[n.song]).toBeDefined();
    expect(PAGE_BY_ID.invisible.weakness).toBe('flour');
    expect(PAGE_BY_ID.guest).toBeDefined();
    expect(PAGE_BY_ID.suitcase).toBeDefined();
    expect(CHAPTERS['before-night6']).toBeDefined();
    expect(CHAPTER_ORDER.indexOf('after-night6')).toBeLessThan(CHAPTER_ORDER.indexOf('finale'));
    expect(nightCards(6).length).toBe(3);
    expect(nightCards(6).some((id) => CARDS[id].needs)).toBe(true);
    const map = new TileMap(levelToTiled(n.source));
    expect(map.objectsOfType('guest').length).toBeGreaterThanOrEqual(2);
    expect(map.objectsOfType('suitcase').length).toBeGreaterThanOrEqual(3);
    // his page sits behind Bruno's service door: a cracked wall just before it
    const page = map.objectsOfType('page').find((p) => String(p.props.page ?? n.page) === 'invisible')!;
    const ptx = Math.floor(page.x / 16);
    let wall = false;
    for (let tx = ptx - 12; tx < ptx; tx++) for (let ty = 0; ty < map.height; ty++) if (map.kindAt(tx, ty) === 'cracked') wall = true;
    expect(wall).toBe(true);
  });

  it('a guest is invisible: shots pass through until flour shows it up', () => {
    const { world, map, tick } = setupWorld(floor('...P............u...............'));
    const g = world.all<Guest>('enemy').find((e) => e instanceof Guest)!;
    expect(g).toBeDefined();
    expect(g.visible).toBe(false);
    expect(g.hit(world, 'pebble', 1, g.x)).toBe(false);
    expect(g.hp).toBe(2);
    // it leaves footprints as it walks
    tick([], 60);
    expect(g.prints.prints.length).toBeGreaterThan(1);
    expect(g.prints.prints.every((p) => p.t < PRINT_LIFE)).toBe(true);
    // garlic flour: visible, and now a pebble hurts
    expect(g.hit(world, 'garlic', 1, g.x)).toBe(true);
    expect(g.visible).toBe(true);
    expect(g.hit(world, 'pebble', 1, g.x)).toBe(true);
    expect(g.dead).toBe(true);
    void map;
  });

  it('a suitcase sits still until you come close, then hops at you', () => {
    const { world, player, tick } = setupWorld(floor('...P......................k.....'));
    const s = world.all<Suitcase>('enemy').find((e) => e instanceof Suitcase)!;
    const x0 = s.x;
    tick([], 60);
    expect(s.x).toBeCloseTo(x0, 0);
    player.respawn(s.x - 40, s.y + s.h);
    tick([], 30);
    expect(s.x).toBeLessThan(x0 - 4);
  });

  it('the Invisible Man: shots pass through him, flour shows him, and without his page nothing hurts', () => {
    const { world, tick, boss } = lobby(false);
    const hp = boss.machine.hp;
    expect(boss.visible).toBe(false);
    expect(boss.hit(world, 'pebble', 1, boss.x)).toBe(false);
    flour(world, boss);
    tick([], 2);
    expect(boss.visible).toBe(true);
    expect(boss.vulnerable).toBe(false); // no page
    expect(boss.hit(world, 'pebble', 1, boss.x)).toBe(false);
    expect(boss.machine.hp).toBe(hp);
    // the flour falls off by itself
    tick([], 60 * (InvisibleMan.FLOUR + 1));
    expect(boss.visible).toBe(false);
  });

  it('floured, one hit lands; then he runs to the fountain and washes it off', () => {
    const { world, tick, boss } = lobby();
    const fountain = world.find<Fountain>('fountain')!;
    expect(fountain).toBeDefined();
    boss.body.x = 30;
    flour(world, boss);
    tick([], 2);
    expect(boss.vulnerable).toBe(true);
    expect(boss.hit(world, 'pebble', 1, boss.x)).toBe(true);
    expect(boss.machine.hp).toBe(boss.machine.maxHp - 1);
    // a second shot before he's washed doesn't count
    expect(boss.hit(world, 'pebble', 1, boss.x)).toBe(false);
    tick([], 1);
    expect(boss.machine.state).toBe('wash');
    for (let i = 0; i < 60 * 6 && boss.visible; i++) tick([], 1);
    expect(boss.visible).toBe(false);
    expect(Math.abs(boss.centerX - fountain.centerX)).toBeLessThan(8);
    expect(boss.machine.state).toBe('prowl');
  });

  it('phase three: footprints with nobody in them; flour shows they are empty', () => {
    const { world, tick, boss } = lobby();
    boss.machine.damage(boss.machine.hp - 2);
    expect(boss.machine.phaseIndex).toBe(2);
    tick([], 1);
    const decoys = world.all<Decoy>('decoy');
    expect(decoys.length).toBe(2);
    tick([], 60);
    expect(decoys.every((d) => d.prints.prints.length > 0)).toBe(true);
    expect(decoys[0].hit(world, 'pebble')).toBe(false);
    expect(decoys[0].hit(world, 'garlic')).toBe(true);
    expect(decoys[0].dead).toBe(true);
  });

  it('a scripted fight beats him: flour, hit, let him wash, again, through all three phases', () => {
    const { world, tick, boss } = lobby();
    let defeated = '';
    world.events.onBossDefeated = (id: string) => (defeated = id);
    const seen = new Set<number>();
    for (let round = 0; round < 12 && !defeated; round++) {
      // wait for him to finish washing, then flour him and hit him while he's stunned
      for (let i = 0; i < 60 * 8 && (boss.visible || boss.needsWash); i++) tick([], 1);
      flour(world, boss);
      tick([], 3);
      seen.add(boss.machine.phaseIndex);
      expect(boss.hit(world, 'pebble', 1, boss.x)).toBe(true);
      tick([], 60 * 3);
    }
    expect(seen).toEqual(new Set([0, 1, 2]));
    expect(defeated).toBe('invisible');
    expect(world.all<Decoy>('decoy').length).toBe(0);
  });

  it("the finale's fifth seal is his: flour it, then shoot it", () => {
    const { world } = setupWorld(floor('...P............................'));
    const s = world.add(new Seal(100, 180, 'unseen'));
    let lit = 0;
    world.events.onSeal = (n: number) => (lit = n);
    expect(s.hit(world, 'pebble')).toBe(false);
    expect(s.hit(world, 'garlic')).toBe(true);
    expect(s.done).toBe(false);
    expect(s.hit(world, 'pebble')).toBe(true);
    expect(s.done).toBe(true);
    expect(lit).toBe(1);
  });
});
