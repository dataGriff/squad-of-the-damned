import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DEFAULT_BINDINGS, DEFAULT_P2_BINDINGS, GamepadSource, InputState, KeyboardSource, boundCodes } from '../src/engine/input';
import { SaveStore } from '../src/engine/save';
import { Game } from '../src/game/scenes/scene';
import { Tether, coopFocus, type CoopPlayer } from '../src/game/coop';
import { setupWorld } from './helpers/world';
import { HeartPickup } from '../src/game/objects';

const E = '................................';
const floor = (row: string, above: string[] = []) => [...Array(12 - above.length).fill(E), ...above, row, '################################', '################################'];

describe('two players, two sets of controls (#77)', () => {
  const g = globalThis as { window?: unknown };
  let had: unknown;
  beforeAll(() => {
    had = g.window;
    g.window = new EventTarget();
  });
  afterAll(() => {
    g.window = had;
  });
  const key = (code: string) => ({ code, repeat: false, preventDefault() {} });

  it('on the keyboard, player two takes the right half and player one stops reading it', () => {
    const in1 = new InputState();
    const in2 = new InputState();
    const t = new EventTarget();
    const keys1 = new KeyboardSource(in1.addSource(), DEFAULT_BINDINGS, in1, t);
    const keys2 = new KeyboardSource(in2.addSource(), DEFAULT_P2_BINDINGS, in2, t);
    const save = new SaveStore(null);
    const game = Object.assign(Object.create(Game.prototype), { save, coopSources: { keys1, keys2, pad1: new GamepadSource(new Set(), DEFAULT_BINDINGS), pad2: new GamepadSource(new Set(), DEFAULT_BINDINGS) } }) as Game;
    // single player: the arrows are player one's, and player two hears nothing
    save.data.options.coop = 'off';
    game.applyCoop();
    keys1.onKey(key('ArrowRight'), true);
    keys2.onKey(key('ArrowRight'), true);
    in1.tick();
    in2.tick();
    expect(in1.isDown('right')).toBe(true);
    expect(in2.isDown('right')).toBe(false);
    keys1.onKey(key('ArrowRight'), false);
    keys2.onKey(key('ArrowRight'), false);
    // co-op on the keyboard
    save.data.options.coop = 'keys';
    game.applyCoop();
    for (const k of [keys1, keys2]) {
      k.onKey(key('ArrowRight'), true);
      k.onKey(key('KeyA'), true);
      k.onKey(key('Slash'), true);
      k.onKey(key('KeyZ'), true);
    }
    in1.tick();
    in2.tick();
    expect([in1.isDown('left'), in1.isDown('right'), in1.isDown('jump')]).toEqual([true, false, true]);
    expect([in2.isDown('left'), in2.isDown('right'), in2.isDown('jump')]).toEqual([false, true, true]);
    // player one's keys and player two's never overlap
    const p1 = boundCodes(DEFAULT_BINDINGS);
    const shared = [...boundCodes(DEFAULT_P2_BINDINGS)].filter((c) => p1.has(c) && !c.startsWith('Arrow'));
    expect(shared).toEqual([]);
  });

  it('with gamepads, player two takes the second pad and player one ignores it', () => {
    const in1 = new InputState();
    const in2 = new InputState();
    const pad1 = new GamepadSource(in1.addSource(), DEFAULT_BINDINGS, in1);
    const pad2 = new GamepadSource(in2.addSource(), DEFAULT_BINDINGS, in2);
    pad2.only = 1;
    const pressed = (i: number) => ({ buttons: Array.from({ length: 16 }, (_, b) => ({ pressed: b === i, touched: false, value: b === i ? 1 : 0 })), axes: [0, 0] });
    const pads = [pressed(14), pressed(0)]; // pad one holds left, pad two holds jump
    const run = () => {
      pad1.poll(pads);
      pad2.poll(pads);
      in1.tick();
      in2.tick();
    };
    // single player: any pad drives player one
    pad2.enabled = false;
    run();
    expect([in1.isDown('left'), in1.isDown('jump'), in2.isDown('jump')]).toEqual([true, true, false]);
    // co-op on pads
    pad2.enabled = true;
    pad1.skip = 1;
    run();
    expect([in1.isDown('left'), in1.isDown('jump')]).toEqual([true, false]);
    expect([in2.isDown('left'), in2.isDown('jump')]).toEqual([false, true]);
  });
});

describe('co-op play (#77)', () => {
  it('each player moves on their own input, as their own kid', () => {
    const { player, player2, tick } = setupWorld(floor('...P............................'), 'sling', [], { p2: 'big' });
    expect(player2!.kidId).toBe('big');
    const x1 = player.centerX;
    const x2 = player2!.centerX;
    tick([], 40, ['right']);
    expect(player.centerX).toBeCloseTo(x1, 0);
    expect(player2!.centerX).toBeGreaterThan(x2 + 30);
    tick(['left'], 20, []);
    expect(player.centerX).toBeLessThan(x1 - 10);
  });

  it("swapping skips the other player's kid, and each keeps their own", () => {
    const { world, player, player2, squad, tick } = setupWorld(floor('...P............................'), 'sling', [], { p2: 'garlic' });
    tick(['swap'], 1);
    tick([], 12);
    expect(squad.active).toBe('big'); // not Mo: player two has her
    expect(player.kidId).toBe('big');
    tick([], 1, ['swap']);
    tick([], 12);
    expect(player2!.kidId).toBe('little'); // past Bruno, who's taken now
    expect(squad.active).toBe('big'); // player two's swap leaves player one's kid alone
    expect(player2!.swapToKid(world, 'big')).toBe(false);
  });

  it('hearts are shared: a hit on either costs the squad', () => {
    const { world, player, player2, squad, tick } = setupWorld(floor('...P............................'), 'sling', [], { p2: 'big' });
    const hp = squad.hp;
    player2!.hurt(world, player2!.centerX + 10);
    expect(squad.hp).toBe(hp - 1);
    tick([], 120);
    player.hurt(world, player.centerX + 10);
    expect(squad.hp).toBe(hp - 2);
  });

  it('either player can pick things up, and hazards hurt either', () => {
    const { world, player2, squad, tick } = setupWorld(floor('...P............................'), 'sling', [], { p2: 'big' });
    player2!.hurt(world, 0);
    const hp = squad.hp;
    const heart = world.add(new HeartPickup(player2!.x + 30, player2!.y + player2!.h - 16));
    tick([], 40, ['right']);
    expect(heart.dead).toBe(true);
    expect(squad.hp).toBeGreaterThan(hp);
  });

  it('player two falling out of the level costs a heart and brings them back beside player one', () => {
    const rows = floor('...P............................').map((r, y) => (y >= 13 ? '#'.repeat(8) + '.'.repeat(24) : r));
    const { player, player2, squad, tick } = setupWorld(rows, 'sling', [], { p2: 'big' });
    const hp = squad.hp;
    tick([], 70, ['right']); // off the edge
    tick([], 200);
    expect(squad.hp).toBe(hp - 1);
    expect(player2!.dead).toBe(false);
    expect(Math.abs(player2!.centerX - player.centerX)).toBeLessThan(16);
  });

  it("two bodies aren't a ladder: players don't stand on each other", () => {
    const { player, player2, tick } = setupWorld(floor('...P............................'), 'big', [], { p2: 'little' });
    player2!.respawn(player.x, player.y - 2);
    tick([], 30);
    expect(player2!.y + player2!.h).toBeCloseTo(player.y + player.h, 0); // fell through to the floor
  });
});

describe('the shared camera (#77)', () => {
  type Fake = CoopPlayer & { x: number; feet: number };
  const p = (x: number, y = 200, o: Partial<CoopPlayer> = {}): Fake => {
    const me: Fake = {
      x,
      feet: y,
      get centerX(): number {
        return me.x;
      },
      get centerY(): number {
        return me.feet - 8;
      },
      facing: 1,
      look: { v: 0, vy: 0 },
      dead: false,
      onGround: true,
      w: 12,
      get y(): number {
        return me.feet - 16;
      },
      h: 16,
      respawn(nx: number, feet: number) {
        me.x = nx + 6;
        me.feet = feet;
      },
      ...o,
    };
    return me;
  };

  it('frames both, leaning toward whoever is ahead', () => {
    const f = coopFocus(p(100), p(200, 200, { facing: -1 }));
    expect(f.x).toBeGreaterThan(150);
    expect(f.x).toBeLessThan(200);
    expect(f.facing).toBe(-1); // the leader's way
    expect(coopFocus(p(100), null).x).toBe(100);
    // too far apart: the leader alone
    expect(coopFocus(p(100), p(600)).x).toBe(600);
  });

  it('a player left off screen gets an arrow, then is pulled to the other', () => {
    const a = p(100);
    const b = p(900);
    const t = new Tether(2);
    const cam = { x: 0, y: 0 };
    expect(t.update(a, b, cam, 1)).toBeNull();
    expect(t.stray).toBe(b);
    expect(t.update(a, b, cam, 0.5)).toBeNull();
    expect(t.update(a, b, cam, 0.6)).toBe(b);
    expect(b.centerX).toBeCloseTo(a.centerX, 0);
    expect(t.stray).toBeNull();
  });

  it('waits for the leader to land before pulling, and lets go when both are back on screen', () => {
    const a = p(100, 200, { onGround: false });
    const b = p(-200);
    const t = new Tether(2);
    expect(t.update(a, b, { x: 0, y: 0 }, 3)).toBeNull();
    b.x = 120;
    expect(t.update(a, b, { x: 0, y: 0 }, 0.1)).toBeNull();
    expect(t.stray).toBeNull();
    expect(t.t).toBe(0);
  });
});
