import { describe, expect, it } from 'vitest';
import { setupWorld } from './helpers/world';
import { spawnBoss, VampireCount, StitchedGiant, Wolfman, Mummy, GillCreature } from '../src/game/bosses';
import type { Boss } from '../src/game/bosses/base';
import { Gravestone, ThrownStone, Winch, Geyser } from '../src/game/bosses/arena';
import { Boulder } from '../src/game/projectiles';
import type { Sluice } from '../src/game/objects';
import * as S from '../src/game/levels/segments';
import type { World } from '../src/game/world';

const ARENAS: Record<string, string[]> = { vampire: S.ARENA_VAMPIRE, giant: S.ARENA_GIANT, wolfman: S.ARENA_WOLF, mummy: S.ARENA_MUMMY, gill: S.ARENA_GILL, invisible: S.ARENA_INVISIBLE };

/** A world holding one arena, the boss spawned at its B, its page found, and the intro skipped. */
function arena<T extends Boss>(id: string) {
  const rows = ARENAS[id].map((r, y) => (y === 12 ? 'P' + r.slice(1) : r));
  const env = setupWorld(rows);
  const o = env.map.objectsOfType('boss')[0];
  const boss = spawnBoss(id, o.x, o.y + o.h) as unknown as T;
  boss.arenaX = 0;
  boss.arenaW = 256;
  (boss as unknown as { arenaTop: number }).arenaTop = 0;
  boss.introTime = 0;
  env.world.add(boss);
  env.world.bossActive = id;
  env.world.save.data.pages.push(id);
  env.player.invuln = 1e9; // these tests are about the boss
  env.tick([], 1);
  return { ...env, boss };
}
/** Straight to the third phase: three hits left of nine. */
function toPhaseThree(boss: Boss): void {
  boss.machine.damage(boss.machine.hp - 3);
  expect(boss.machine.phaseIndex).toBe(2);
}
function until(tick: (h?: never[], n?: number) => void, cond: () => boolean, seconds = 6): void {
  for (let i = 0; i < seconds * 60 && !cond(); i++) tick([], 1);
  expect(cond()).toBe(true);
}
const finish = (world: World, boss: Boss, kind: 'pebble' | 'silver' | 'fire' = 'pebble') => {
  for (let i = 0; i < 3; i++) expect(boss.hit(world, kind, 1, boss.x - 20)).toBe(true);
  expect(boss.defeatTime).toBeGreaterThanOrEqual(0);
};

describe('boss third phases (#76)', () => {
  it('every boss has three phases, and the third has an attack with a wind-up it never used before', () => {
    for (const id of Object.keys(ARENAS)) {
      const b = spawnBoss(id, 100, 200)!;
      const ph = b.machine.phases;
      expect(ph.length, id).toBe(3);
      const before = new Set([...Object.keys(ph[0].states), ...Object.keys(ph[1].states)]);
      const fresh = Object.entries(ph[2].states).filter(([name]) => !before.has(name));
      expect(fresh.some(([, st]) => (st.telegraph ?? 0) > 0), `${id}: ${fresh.map(([n]) => n)}`).toBe(true);
    }
  });

  it('the Count blows out the candles, and can only be hurt in their light', () => {
    const { world, tick, boss, player } = arena<VampireCount>('vampire');
    toPhaseThree(boss);
    expect(boss.candles.length).toBe(3);
    expect(boss.candles.every((k) => k.lit)).toBe(true);
    until(tick, () => boss.dark);
    expect(boss.candles.some((k) => k.lit)).toBe(false);
    // the gust blows you back, but not out of the arena
    tick([], 60);
    expect(player.y).toBeGreaterThan(0);
    expect(player.x).toBeGreaterThanOrEqual(0);
    expect(player.x).toBeLessThan(256);
    // nothing lands in the dark
    boss.body.x = 100;
    boss.body.y = 30;
    expect(boss.hit(world, 'garlic', 1, 0)).toBe(false);
    // Casey relights a candle; in its light garlic stuns him and anything hurts
    const k = boss.candles[0];
    expect(k.hit(world, 'garlic')).toBe(false);
    expect(k.hit(world, 'pebble')).toBe(true);
    expect(k.lit).toBe(true);
    boss.body.x = k.lightX - boss.body.w / 2;
    boss.body.y = k.lightY - boss.body.h / 2;
    expect(boss.hit(world, 'garlic', 1, 0)).toBe(true);
    expect(boss.machine.state).toBe('stunned');
    expect(boss.hit(world, 'pebble', 1, 0)).toBe(true);
    expect(boss.hit(world, 'pebble', 1, 0)).toBe(true);
    expect(boss.defeatTime).toBeGreaterThanOrEqual(0);
    expect(boss.dark).toBe(false); // the lights come back
  });

  it('the Giant tears up gravestones that land as cover, and boulders break on them', () => {
    const { world, tick, boss } = arena<StitchedGiant>('giant');
    toPhaseThree(boss);
    expect(boss.machine.state).toBe('tear');
    until(tick, () => world.all('boulder').some((b) => b instanceof ThrownStone));
    until(tick, () => boss.stones() > 0);
    const g = world.all<Gravestone>('crate').find((c) => c instanceof Gravestone)!;
    const rock = world.add(new Boulder(g.x - 24, g.y + 3, 240, 0));
    tick([], 12);
    expect(rock.dead).toBe(true);
    expect(g.dead).toBe(false);
    // with two stones down he throws a barrage instead
    world.add(new Gravestone(40, 192));
    world.add(new Gravestone(200, 192));
    boss.machine.transition('walk');
    until(tick, () => boss.machine.state === 'barrage');
    until(tick, () => boss.volley === 3);
    finish(world, boss, 'fire');
  });

  it('the Wolfman takes the rooftops: pounces on you below, and lands winded if you follow him up', () => {
    const { world, tick, boss, player } = arena<Wolfman>('wolfman');
    toPhaseThree(boss);
    expect(boss.machine.state).toBe('moon');
    until(tick, () => boss.machine.state === 'perch');
    expect(boss.ledges.length).toBe(2);
    expect(boss.body.y + boss.body.h).toBe(boss.ledges[0].top);
    // you're on the floor: he pounces
    until(tick, () => boss.machine.state === 'pounce');
    expect(boss.vulnerable).toBe(false);
    until(tick, () => boss.machine.state === 'perch');
    // follow him up (onto the other rooftop): he bounds across and lands winded
    const other = boss.ledges.reduce((a, b) => (Math.abs(b.x - boss.centerX) > Math.abs(a.x - boss.centerX) ? b : a));
    player.body.x = other.x - player.body.w / 2;
    player.body.y = other.top - player.body.h;
    until(tick, () => boss.machine.state === 'winded');
    expect(boss.vulnerable).toBe(true);
    finish(world, boss, 'silver');
  });

  it('the Mummy pins a kid with a floor sweep; swapping snaps the bandage and he staggers', () => {
    const { world, tick, boss, player } = arena<Mummy>('mummy');
    toPhaseThree(boss);
    until(tick, () => boss.machine.state === 'sweep');
    until(tick, () => player.pinned);
    expect(boss.machine.state).toBe('hold');
    const x = player.body.x;
    tick(['right'] as never[], 10);
    expect(Math.abs(player.body.x - x)).toBeLessThan(1);
    tick(['swap'] as never[], 1);
    until(tick, () => boss.machine.state === 'stagger');
    expect(player.pinned).toBe(false);
    expect(boss.vulnerable).toBe(true);
    finish(world, boss);
  });

  it('a pinned kid who never swaps gets hurt and let go', () => {
    const { tick, boss, player } = arena<Mummy>('mummy');
    toPhaseThree(boss);
    until(tick, () => player.pinned);
    until(tick, () => !player.pinned, 4);
    expect(boss.machine.state).toBe('shuffle');
  });

  it('the Gill creature floods the arena again: Pip turns the winch, then Bruno breaks the sluice', () => {
    const { world, tick, boss, player, squad, map } = arena<GillCreature>('gill');
    const sluice = world.find<Sluice>('sluice')!;
    // phase two ends drained: break the sluice and empty the water, as the night does
    for (let i = 0; i < 3; i++) sluice.hit(world, 'melee');
    for (let ty = 0; ty < map.height; ty++) for (let tx = 0; tx < map.width; tx++) if (map.kindAt(tx, ty) === 'water') map.setTile(tx, ty, 0);
    world.waterLevel = null;
    tick([], 2);
    toPhaseThree(boss);
    expect(sluice.broken).toBe(false);
    expect(sluice.locked).toBe(true);
    const winch = world.find<Winch>('winch')!;
    expect(winch).toBeDefined();
    until(tick, () => !boss.flooding);
    expect(map.kindAt(5, 12)).toBe('water');
    expect(world.waterLevel).toBe(10 * 16);
    // jammed: Bruno's punches do nothing yet
    for (let i = 0; i < 3; i++) sluice.hit(world, 'melee');
    expect(sluice.broken).toBe(false);
    // only Pip's hands fit the winch
    const stand = () => {
      player.body.x = winch.x + 4;
      player.body.y = winch.y + winch.h - player.body.h;
      player.body.vy = 0;
    };
    stand();
    tick([], 1);
    expect(winch.turned).toBe(false);
    squad.swapTo('little');
    stand();
    tick([], 1);
    expect(winch.turned).toBe(true);
    tick([], 1);
    expect(sluice.locked).toBe(false);
    for (let i = 0; i < 3; i++) sluice.hit(world, 'melee');
    expect(sluice.broken).toBe(true);
    tick([], 1);
    expect(boss.machine.state).toBe('gasp');
    finish(world, boss);
  });

  it('the Gill creature raises geysers under you while the water is up', () => {
    const { world, tick, boss } = arena<GillCreature>('gill');
    toPhaseThree(boss);
    boss.machine.transition('geyser');
    until(tick, () => world.entities.some((e) => e instanceof Geyser));
    const g = world.entities.find((e): e is Geyser => e instanceof Geyser)!;
    expect(g.spouting).toBe(false); // bubbles first
    until(tick, () => g.spouting, 1);
  });
});
