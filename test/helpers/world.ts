/** A real World with the Player standing at 'P', for tests that need physics. */
import { TileMap, levelToTiled, type LevelSource } from '../../src/engine/tilemap';
import { Camera } from '../../src/engine/camera';
import { Particles } from '../../src/engine/particles';
import { InputState, type Action } from '../../src/engine/input';
import { SaveStore } from '../../src/engine/save';
import { World } from '../../src/game/world';
import { Player } from '../../src/game/player';
import { Squad, KIDS, type KidId } from '../../src/game/squad';
import { spawnObject } from '../../src/game/objects';
import { spawnEnemy } from '../../src/game/enemies/fodder';
import { findCurtains } from '../../src/game/gates';

export const DT = 1 / 60;

export function setupWorld(rows: string[], kid: KidId = 'sling', objects: LevelSource['objects'] = []) {
  const map = new TileMap(levelToTiled({ id: 't', theme: 'suburb', rows, objects }));
  const input = new InputState();
  const keys = input.addSource();
  const squad = new Squad(['sling', 'garlic', 'big', 'little'], 5, kid);
  const events = { onPlayerDeath() {}, onLevelComplete() {}, onBossDefeated() {}, onPage() {}, onCheckpoint() {}, onSeal() {} };
  const world = new World(map, new Camera(), new Particles(), squad, new SaveStore(null), input, events, 't');
  const start = map.objectsOfType('player')[0];
  const player = new Player(start.x, start.y + start.h, KIDS[kid]);
  player.worldRef = world;
  world.player = player;
  world.add(player);
  for (const o of map.objects) {
    const e = spawnObject(o, 'vampire') ?? spawnEnemy(o.type, o.x, o.y);
    if (e) world.add(e);
  }
  for (const c of findCurtains(map)) world.add(c);
  const tick = (held: Action[] = [], n = 1) => {
    for (let i = 0; i < n; i++) {
      keys.clear();
      held.forEach((a) => keys.add(a));
      input.tick();
      world.update(DT);
    }
  };
  tick([], 30);
  return { map, world, player, squad, tick };
}
