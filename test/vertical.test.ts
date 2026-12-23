import { describe, expect, it } from 'vitest';
import { Camera } from '../src/engine/camera';
import { TileMap, levelToTiled } from '../src/engine/tilemap';
import { NIGHTS } from '../src/game/levels/nights';
import { unreachable } from '../src/game/levels/reach';
import { Player } from '../src/game/player';
import { setupWorld } from './helpers/world';

const SCREEN = 15;
const mapOf = (i: number) => new TileMap(levelToTiled(NIGHTS[i].source));

describe('vertical sections (#72)', () => {
  it('three nights have a section at least two screens tall', () => {
    const tall = NIGHTS.filter((n) => mapOf(NIGHTS.indexOf(n)).height >= SCREEN * 2).map((n) => n.id);
    expect(tall.length).toBeGreaterThanOrEqual(3);
    expect(tall).toEqual(expect.arrayContaining(['night1', 'night4', 'night5']));
  });

  it('the attic and the sewer shaft are on the route: wall off the top screen and the exit is gone', () => {
    for (const i of [0, 3]) {
      const m = mapOf(i);
      expect(unreachable(m, ['exit', 'arena']), NIGHTS[i].id).toEqual([]);
      for (let ty = 0; ty < m.height - SCREEN; ty++) for (let tx = 0; tx < m.width; tx++) m.setTile(tx, ty, 2);
      expect(unreachable(m, ['arena']).length, NIGHTS[i].id).toBe(1);
    }
  });

  it('the drain starts on the top screen and its arena is on the bottom one', () => {
    const m = mapOf(4);
    const start = m.objectsOfType('player')[0];
    expect(start.y).toBeLessThan(SCREEN * 16);
    expect(m.objectsOfType('arena')[0].y).toBe(m.pixelHeight - 240);
  });
});

describe('camera, vertically (#72)', () => {
  const tall = () => {
    const c = new Camera();
    c.bounds = { x: 0, y: 0, w: 2000, h: 720 };
    return c;
  };

  it('has a vertical dead-zone, then follows up and down', () => {
    const c = tall();
    c.snapTo(500, 400, 1);
    const y0 = c.y;
    c.update(500, 410, 1, 1 / 60);
    expect(c.y).toBe(y0);
    for (let i = 0; i < 60; i++) c.update(500, 400 - i * 3, 1, 1 / 60);
    expect(c.y).toBeLessThan(y0 - 100);
    for (let i = 0; i < 60; i++) c.update(500, 600, 1, 1 / 60);
    expect(c.y + 120).toBeGreaterThan(560);
  });

  it('looks up or down on request and comes back', () => {
    const c = tall();
    c.snapTo(500, 360, 1);
    const y0 = c.y;
    for (let i = 0; i < 90; i++) c.update(500, 360, 1, 1 / 60, { v: -1 });
    expect(c.y).toBeLessThanOrEqual(y0 - c.lookV + c.deadZoneH / 2);
    for (let i = 0; i < 90; i++) c.update(500, 360, 1, 1 / 60, { v: 1 });
    expect(c.y).toBeGreaterThanOrEqual(y0 + c.lookV - c.deadZoneH / 2);
    for (let i = 0; i < 120; i++) c.update(500, 360, 1, 1 / 60);
    expect(c.lookY).toBe(0);
  });

  it('leads a long fall', () => {
    const c = tall();
    c.snapTo(500, 200, 1);
    for (let i = 0; i < 60; i++) c.update(500, 200, 1, 1 / 60, { vy: 400 });
    expect(c.lookY).toBe(c.fallLead);
    for (let i = 0; i < 60; i++) c.update(500, 200, 1, 1 / 60, { vy: 100 });
    expect(c.lookY).toBe(0);
  });

  it('frames an arena on the bottom screen of a tall level, even while looking', () => {
    const c = tall();
    c.lockZones = [{ x: 1024, y: 480, w: 256, h: 240 }];
    c.snapTo(1100, 600, 1);
    for (let i = 0; i < 120; i++) c.update(1150, 600, 1, 1 / 60, { v: -1 });
    expect(c.x).toBe(1024);
    expect(c.y).toBe(480);
  });
});

describe('looking up and down (#72)', () => {
  const E = '................................';
  const rows = [...Array(12).fill(E), '...P............................', '################################', '################################'];

  it('a held direction looks after a moment, only while standing still', () => {
    const { player, tick } = setupWorld(rows);
    tick([], 30);
    expect(player.look.v).toBe(0);
    tick(['up'], 10);
    expect(player.look.v).toBe(0); // not straight away: up is also for ladders and doors
    tick(['up'], Math.ceil(Player.LOOK_DELAY * 60));
    expect(player.look.v).toBe(-1);
    tick([], 1);
    expect(player.look.v).toBe(0);
    tick(['down'], Math.ceil(Player.LOOK_DELAY * 60) + 12);
    expect(player.look.v).toBe(1);
    tick(['right', 'up'], 40);
    expect(player.look.v).toBe(0); // walking cancels it
  });
});
