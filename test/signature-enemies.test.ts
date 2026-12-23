import { describe, expect, it } from 'vitest';
import { setupWorld } from './helpers/world';
import { Armour, Crow, Eel, Ghost, MumRat } from '../src/game/enemies/signature';
import { MANUAL_PAGES } from '../src/game/manual';
import { NIGHTS } from '../src/game/levels/nights';
import { SIGNATURE_ART } from '../src/game/art/signature';
import { artRegistry } from '../src/game/art/registry';
import type { World } from '../src/game/world';

const E = '................................';
const G = '################################';
/** Ground on rows 13-14, with the given rows just above it. */
const level = (...above: string[]) => [...Array(13 - above.length).fill(E), ...above, G, G];
const first = <T>(world: World, type: new (...a: never[]) => T) => world.entities.find((e) => e instanceof type) as T;

describe('signature enemies (#73)', () => {
  it('the suit of armour stands still until you come close, then marches', () => {
    const { world, player, tick } = setupWorld(level('.P..........................a...'));
    const a = first(world, Armour);
    expect(a.state).toBe('still');
    player.body.x = a.x - 40;
    tick([], Math.ceil(Armour.WAKE_TIME * 60) + 5);
    expect(a.state).toBe('march');
  });

  it('shots spark off the armour; Bruno knocks it flat', () => {
    const { world, tick } = setupWorld(level('.P..........................a...'));
    const a = first(world, Armour);
    expect(a.hit(world, 'pebble', 1, a.x - 10)).toBe(true); // the shot stops...
    expect(a.dead).toBe(false); // ...but does nothing
    expect(a.state).toBe('waking'); // except wake it
    a.hit(world, 'silver', 2, a.x - 10);
    expect(a.dead).toBe(false);
    a.hit(world, 'melee', 1, a.x - 10);
    expect(a.dead).toBe(true);
    tick([], 1);
  });

  it('a ghost is untouchable while hidden; garlic shows it up and stuns it', () => {
    const { world, tick } = setupWorld(level('.P......................o.......'));
    const g = first(world, Ghost);
    expect(g.visible).toBe(false);
    expect(g.hit(world, 'pebble', 1, 0)).toBe(false); // straight through
    expect(g.hit(world, 'garlic', 1, 0)).toBe(true);
    g.stun(2.5);
    expect(g.visible).toBe(true);
    expect(g.hit(world, 'pebble', 1, 0)).toBe(true);
    expect(g.dead).toBe(true);
    tick([], 1);
  });

  it('lightning shows a ghost too, and it drifts through walls', () => {
    const { world, player, tick } = setupWorld(level('.P..............##.o............', '................##..............'));
    const g = first(world, Ghost);
    world.lightning = 1;
    tick([], 1);
    expect(g.visible).toBe(true);
    world.lightning = 0;
    tick([], 1);
    expect(g.visible).toBe(false);
    // let it come for the player through the wall
    player.body.x = 13 * 16;
    const x = g.x;
    tick([], 240);
    expect(g.x).toBeLessThan(x - 40);
  });

  it('a crow waits, winds up, then dives in an arc through where you are', () => {
    const { world, player, tick } = setupWorld(level('.....................c..........', E, E, E, '.P..............................'));
    const c = first(world, Crow);
    const perchY = c.y;
    player.body.x = c.x - 70;
    let lowest = c.y;
    let state = new Set<string>();
    for (let i = 0; i < 150; i++) {
      tick([], 1);
      state.add(c.state);
      lowest = Math.max(lowest, c.y);
    }
    expect([...state]).toEqual(expect.arrayContaining(['windup', 'dive', 'return']));
    expect(lowest).toBeGreaterThan(perchY + 10);
    // and one shot brings it down
    expect(c.hit(world, 'pebble', 1, 0)).toBe(true);
    expect(c.dead).toBe(true);
  });

  it('a mummified rat falls apart and pulls itself back together', () => {
    const { world, tick } = setupWorld(level('.P......................m.......'));
    const m = first(world, MumRat);
    expect(m.hit(world, 'pebble', 1, 0)).toBe(true);
    expect(m.state).toBe('heap');
    expect(m.dead).toBe(false);
    expect(m.hit(world, 'melee', 1, 0)).toBe(false); // just bandages now
    tick([], Math.ceil((MumRat.HEAP_TIME + MumRat.STIR_TIME) * 60) + 2);
    expect(m.state).toBe('run');
    expect(m.dead).toBe(false);
  });

  it('silver or garlic keeps a mummified rat down for good', () => {
    for (const kind of ['silver', 'garlic'] as const) {
      const { world } = setupWorld(level('.P......................m.......'));
      const m = first(world, MumRat);
      m.hit(world, 'pebble', 1, 0);
      expect(m.hit(world, kind, 1, 0)).toBe(true);
      expect(m.dead).toBe(true);
    }
  });

  it('an eel lurks, lunges when you stand at the edge, then rests (the bait)', () => {
    const { world, player, tick } = setupWorld(level('.P......~e~~~~~~................'));
    const eel = first(world, Eel);
    expect(world.map.kindAt(9, 12)).toBe('water'); // it lives in water, not a hole in it
    tick([], 1);
    expect(eel.state).toBe('lurk');
    expect(eel.hostile).toBe(false);
    player.body.x = 8 * 16 - player.body.w; // at the water's edge
    let reach = 0;
    for (let i = 0; i < 80; i++) {
      tick([], 1);
      reach = Math.max(reach, eel.out);
      if (eel.state === 'lunge' && eel.out > 10) expect(eel.hostile).toBe(true);
    }
    expect(reach).toBeGreaterThanOrEqual(Eel.REACH - 1);
    expect(eel.state).toBe('rest');
    expect(eel.hostile).toBe(false);
  });

  it('each night has its signature enemy and a page for it in its secret room', () => {
    const want: Record<string, string> = { night1: 'armour', night2: 'ghost', night3: 'crow', night4: 'mumrat', night5: 'eel', night6: 'guest' };
    const chars: Record<string, string> = { armour: 'a', ghost: 'o', crow: 'c', mumrat: 'm', eel: 'e', guest: 'u' };
    for (const n of NIGHTS) {
      const type = want[n.id];
      expect(n.source.rows.some((r) => r.includes(chars[type])), `${n.id} has a ${type}`).toBe(true);
      expect(n.source.objects!.some((o) => o.type === 'page' && o.props?.page === type), `${n.id} has the ${type} page`).toBe(true);
    }
    for (const id of Object.keys(chars)) {
      const page = MANUAL_PAGES.find((p) => p.id === id)!;
      expect(page, id).toBeDefined();
      expect(SIGNATURE_ART[page.art as keyof typeof SIGNATURE_ART]).toBeDefined();
      expect(artRegistry().some((a) => a.id === `enemy:${id}`)).toBe(true);
    }
  });
});
