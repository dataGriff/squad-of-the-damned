import { describe, expect, it } from 'vitest';
import { SAVE_VERSION, SaveStore, bestTime, migrate } from '../src/engine/save';
import { InputState } from '../src/engine/input';
import { TileMap, levelToTiled } from '../src/engine/tilemap';
import { Game, type Scene } from '../src/game/scenes/scene';
import { NightScene } from '../src/game/scenes/night';
import { PostGameScene, SoundTestScene, GalleryScene, startRun } from '../src/game/scenes/postgame';
import { HubScene } from '../src/game/scenes/ui';
import { NIGHTS, rushStage } from '../src/game/levels/nights';
import { MIDNIGHT, RUSH_ORDER, extrasUnlocked, postGameUnlocked, type RunEnd } from '../src/game/postgame';
import { spawnBoss } from '../src/game/bosses';
import { MANUAL_PAGES } from '../src/game/manual';
import { KID_ORDER } from '../src/game/squad';
import { SONGS } from '../src/game/music';
import { SFX, STINGERS, maxIntensity } from '../src/engine/audio';
import { runClock } from '../src/game/hud';
import { setupWorld } from './helpers/world';

/** A finished save in a game with no screen: scenes run, nothing draws. */
function finished() {
  const save = new SaveStore(null);
  const d = save.data;
  d.gameComplete = true;
  d.nightsCleared = NIGHTS.map((n) => n.number);
  d.kidsUnlocked = [...KID_ORDER];
  d.pages = NIGHTS.map((n) => n.page);
  const game = Object.assign(Object.create(Game.prototype), {
    stack: [] as Scene[],
    idle: 0,
    input: new InputState(),
    input2: new InputState(),
    save,
    renderer: { fader: { start() {} } },
  }) as Game;
  return { game, save };
}
const top = (game: Game) => game.stack[game.stack.length - 1];
/** Run the top night scene for n frames. */
const frames = (game: Game, n: number) => {
  for (let i = 0; i < n; i++) (top(game) as NightScene).update(1 / 60);
};
/** Walk into the arena, let the boss wake, and beat it. */
function beatBoss(game: Game) {
  const sc = top(game) as NightScene;
  frames(game, 130); // the intro
  const a = sc.debug.map.objectsOfType('arena')[0];
  sc.debug.player.respawn(a.x + 48, a.y + 208);
  frames(game, 2);
  const boss = sc.debug.boss!;
  expect(boss, 'the boss woke').toBeTruthy();
  sc.debug.world.events.onBossDefeated(boss.id);
  frames(game, 130);
}

describe('after midnight (#82)', () => {
  it('opens from the treehouse once the game is finished, and the extras once every page is found', () => {
    const { save } = finished();
    expect(postGameUnlocked(save.data)).toBe(true);
    expect(extrasUnlocked(save.data)).toBe(false);
    save.data.pages = MANUAL_PAGES.map((p) => p.id);
    expect(extrasUnlocked(save.data)).toBe(true);
    expect(postGameUnlocked(new SaveStore(null).data)).toBe(false);
  });

  it('records are saved, and an old save gains an empty set', () => {
    const old = migrate({ version: 5, nightsCleared: [1], cards: [], results: {}, playtime: 3 });
    expect(old.version).toBe(SAVE_VERSION);
    expect(old.records).toEqual({ bossRush: null, timeAttack: {}, midnight: {} });
    const t: Record<string, number> = {};
    expect(bestTime(t, 'night1', 90)).toBe(true);
    expect(bestTime(t, 'night1', 95)).toBe(false);
    expect(bestTime(t, 'night1', 80)).toBe(true);
    expect(t.night1).toBe(80);
    expect(runClock(83.47)).toBe('1:23.4');
  });

  it('every boss has a rush stage: its arena, a start and the boss, with a walk in', () => {
    expect(RUSH_ORDER).toEqual(NIGHTS.map((n) => n.boss));
    for (const n of NIGHTS) {
      const src = rushStage(n);
      const map = new TileMap(levelToTiled(src));
      expect(map.height, n.id).toBe(15);
      expect(map.objectsOfType('player').length).toBe(1);
      expect(map.objectsOfType('boss').length).toBe(1);
      const arena = map.objectsOfType('arena')[0];
      expect(arena.props.boss).toBe(n.boss);
      // walking right from the start reaches the arena's trigger
      const env = setupWorld(src.rows, 'big', src.objects);
      env.tick(['right'], 90);
      expect(env.player.centerX, n.id).toBeGreaterThan(arena.x + 24);
    }
  });

  it('the boss rush runs every boss back to back, carrying the hearts and the clock, and saves a best time', () => {
    const { game, save } = finished();
    const ends: RunEnd[] = [];
    game.push(new NightScene(game, NIGHTS[0], { mode: 'rush', rush: { stage: 0, hp: 99, time: 0 }, onDone: (e) => ends.push(e) }));
    let hp = 0;
    let played = 0;
    for (let i = 0; i < NIGHTS.length; i++) {
      const sc = top(game) as NightScene;
      expect(sc.mode).toBe('rush');
      expect(sc.debug.map.objectsOfType('arena')[0].props.boss).toBe(NIGHTS[i].boss);
      if (i > 0) expect(sc.debug.world.squad.hp).toBe(hp); // one pool for the whole rush
      sc.debug.world.squad.hp = Math.max(1, sc.debug.world.squad.hp - 1);
      hp = sc.debug.world.squad.hp;
      beatBoss(game);
      played += (sc as unknown as { runTime: number }).runTime;
    }
    expect(ends.length).toBe(1);
    expect(ends[0]).toMatchObject({ mode: 'rush', won: true, record: true });
    // the clock ran across all the stages
    expect(ends[0].time).toBeGreaterThan(0);
    expect(ends[0].time).toBeCloseTo(played, 6);
    expect(save.data.records.bossRush).toBeCloseTo(ends[0].time, 5);
  });

  it('dying in the rush ends it, with no continues', () => {
    const { game } = finished();
    const ends: RunEnd[] = [];
    game.push(new NightScene(game, NIGHTS[2], { mode: 'rush', rush: { stage: 2, hp: 1, time: 50 }, onDone: (e) => ends.push(e) }));
    const sc = top(game) as NightScene;
    frames(game, 130);
    sc.debug.player.invuln = 0;
    sc.debug.player.hurt(sc.debug.world, sc.debug.player.x + 20);
    frames(game, 120);
    expect(ends).toEqual([expect.objectContaining({ mode: 'rush', won: false, record: false })]);
  });

  it('midnight mode: one heart per kid, no lamps, faster enemies, bosses in their final phase', () => {
    const { game } = finished();
    game.push(new NightScene(game, NIGHTS[0], { mode: 'midnight', onDone: () => {} }));
    const sc = top(game) as NightScene;
    const { world, map } = sc.debug;
    expect(world.squad.maxHp).toBe(KID_ORDER.length * MIDNIGHT.heartsPerKid);
    expect(map.objectsOfType('lamp').length).toBeGreaterThan(0);
    expect(world.all('lamp').length).toBe(0);
    expect(world.enemyPace).toBe(MIDNIGHT.enemyPace);
    // and a boss wakes straight into its last phase, after its intro
    frames(game, 130);
    const a = map.objectsOfType('arena')[0];
    sc.debug.player.respawn(a.x + 48, a.y + 208);
    sc.debug.player.invuln = 1e9;
    frames(game, 2);
    const boss = sc.debug.boss!;
    expect(boss.machine.phaseIndex).toBe(0);
    for (let i = 0; i < 600 && boss.introTime > 0; i++) frames(game, 1);
    frames(game, 2);
    expect(boss.machine.phaseIndex).toBe(boss.machine.phases.length - 1);
    expect(boss.machine.dead).toBe(false);
  });

  it('enemies run on the faster clock', () => {
    const E = '................................';
    const rows = [...Array(12).fill(E), 'P.........................r.....', '################################', '################################'];
    const dist = (pace: number) => {
      const env = setupWorld(rows);
      const rat = env.world.all('enemy')[0];
      env.world.enemyPace = pace;
      const x0 = rat.x;
      env.tick([], 30);
      return Math.abs(rat.x - x0);
    };
    expect(dist(MIDNIGHT.enemyPace)).toBeGreaterThan(dist(1) * 1.2);
  });

  it('every boss can be skipped to its final phase', () => {
    for (const id of RUSH_ORDER) {
      const { world } = setupWorld([...Array(12).fill('.'.repeat(32)), 'P' + '.'.repeat(31), '#'.repeat(32), '#'.repeat(32)]);
      const b = spawnBoss(id, 100, 200)!;
      world.add(b);
      b.startFinal = true;
      b.introTime = 0;
      b.update(world, 1 / 60);
      expect(b.machine.phaseIndex, id).toBe(b.machine.phases.length - 1);
      expect(b.machine.hp, id).toBeGreaterThan(0);
    }
  });

  it('time attack and midnight records land in the save and on the menu', () => {
    const { game, save } = finished();
    const ends: RunEnd[] = [];
    game.push(new NightScene(game, NIGHTS[1], { mode: 'timeAttack', onDone: (e) => ends.push(e) }));
    const sc = top(game) as NightScene;
    frames(game, 200);
    sc.debug.world.events.onLevelComplete();
    frames(game, 240);
    expect(ends[0]).toMatchObject({ mode: 'timeAttack', night: 'night2', won: true, record: true });
    expect(save.data.records.timeAttack.night2).toBeCloseTo(ends[0].time, 5);
    // the post-game menu shows it
    const pg = new PostGameScene(game, ends[0]);
    pg.enter = () => {};
    const items = (pg as unknown as { menu: { items: { label: string; value?: string }[] } }).menu.items;
    expect(items.find((i) => i.label === 'TIME ATTACK')!.value).toBe(`1/${NIGHTS.length}`);
    expect((items.find((i) => i.label.startsWith('EXTRAS')) as { disabled?: boolean }).disabled).toBe(true);
  });

  it('every mode starts from the post-game menu, and the hub lists it once the game is done', () => {
    const { game } = finished();
    for (const mode of ['rush', 'timeAttack', 'midnight'] as const) {
      startRun(game, mode, 3);
      const sc = top(game) as NightScene;
      expect(sc).toBeInstanceOf(NightScene);
      expect(sc.mode).toBe(mode);
    }
    const hub = new HubScene(game);
    const labels = (hub as unknown as { menu: { items: { label: string }[] } }).menu.items.map((i) => i.label);
    expect(labels).toContain('AFTER MIDNIGHT');
  });
});

describe('extras (#82)', () => {
  it('the sound test reaches every song at every layer, every stinger and every effect', () => {
    const { game } = finished();
    const st = new SoundTestScene(game);
    expect(st.songs).toEqual(Object.keys(SONGS));
    expect(st.stingers).toEqual(Object.keys(STINGERS));
    expect(st.sfx).toEqual(Object.keys(SFX));
    // stepping the layer row walks 0..max for the boss song and wraps
    st.song = st.songs.indexOf('boss');
    st.row = 1;
    const seen: number[] = [];
    for (let i = 0; i <= maxIntensity(SONGS.boss); i++) {
      seen.push(st.layer);
      (st as unknown as { step(d: number): void }).step(1);
    }
    expect(seen).toEqual([0, 1, 2]);
    expect(st.layer).toBe(0);
  });

  it('the gallery pages through every registered sprite', () => {
    const { game } = finished();
    const g = new GalleryScene(game);
    expect(g.entries.length).toBeGreaterThan(100);
    expect(g.entries.some((e) => e.id === 'boss:invisible')).toBe(true);
  });
});
