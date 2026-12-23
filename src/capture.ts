/**
 * Capture mode (#66): loaded instead of the real-time loop when the page has
 * `?capture`. The random source is seeded, the clock only moves when the game
 * is stepped and the save lives in memory, so a named shot always produces the
 * same 256×240 frame. `npm run test:visual` drives it through `window.__capture`.
 */
import type { Action } from './engine/input';
import { SaveStore } from './engine/save';
import { seedRandom } from './engine/random';
import { clock } from './engine/clock';
import { captions } from './game/captions';
import type { Game } from './game/scenes/scene';
import { TitleScene, HubScene, OptionsScene, ManualScene, GameOverScene, WinScene, ConfirmScene, AssistScene } from './game/scenes/ui';
import { audio } from './engine/audio';
import { NightScene } from './game/scenes/night';
import { StoryScene } from './game/scenes/story';
import { CHAPTERS } from './game/story';
import { NIGHTS, NIGHT_PARTS } from './game/levels/nights';
import * as P from './game/levels/setpieces';
import { MANUAL_PAGES } from './game/manual';
import { Chandelier, Flood, Fog, Sprinkler, Surge } from './game/setpieces';
import { Armour, Crow, Eel, Ghost, MumRat } from './game/enemies/signature';
import type { VampireCount } from './game/bosses';
import { BatCurtain } from './game/gates';
import { Card } from './game/cards';
import { StunCloud } from './game/projectiles';
import { ResultsScene } from './game/scenes/results';
import { PostGameScene, SoundTestScene, GalleryScene } from './game/scenes/postgame';
import { KIDS, type KidId } from './game/squad';
import { SAFE, contains } from './game/design/layout';
import { hasGlyph } from './engine/font';
import { displayGlyph } from './engine/display-font';
import { isRegisteredPair } from './game/art/registry';
import type { SpritePalette } from './game/palette';

const DT = 1 / 60;

export interface Shot {
  /** The 256×240 frame as a PNG data URL. */
  png: string;
  /** Text outside the safe area or missing glyphs (#61), sprites in unregistered palettes (#63). */
  problems: string[];
}

export interface CaptureApi {
  /** Names of every shot, in a stable order. */
  shots: string[];
  /** Reset to a fresh game and play the named shot's setup. */
  shoot(name: string): Shot;
}

/** Shot setups. Each starts from `reset()`: a fresh save, seed 1 and a clock at zero. */
function shotTable(c: Capturer): Record<string, () => void> {
  const g = c.game;
  /** The top of the screen band (a 240px row of screens) holding y: shots place things relative to it (#72). */
  const band = (y: number) => Math.floor(y / 240) * 240;
  /** Point the camera at x on the band holding y. */
  const snap = (d: NightScene['debug'], x: number, y: number) => d.world.camera.snapTo(x, band(y) + 120, 1);
  /** The lowest floor in tile column tx: the y the player's feet stand at. */
  const groundAt = (d: NightScene['debug'], x: number) => {
    const tx = Math.floor(x / 16);
    for (let ty = d.map.height - 1; ty >= 2; ty--) if (d.map.kindAt(tx, ty - 1) === 'empty' && d.map.kindAt(tx, ty - 2) === 'empty' && (d.map.isSolidKind(d.map.kindAt(tx, ty)) || d.map.kindAt(tx, ty) === 'oneway')) return ty * 16;
    return d.map.pixelHeight - 32;
  };
  /** A finished save (#82): every night, every kid, every boss page. */
  const done = () => Object.assign(g.save.data, { gameComplete: true, nightsCleared: NIGHTS.map((n) => n.number), kidsUnlocked: ['sling', 'garlic', 'big', 'little'], pages: NIGHTS.map((n) => n.page) });
  const night = (i: number, at: number, pages: string[] = []) => {
    g.save.data.pages = pages;
    g.replace(new NightScene(g, NIGHTS[i]));
    c.step(10);
    c.press('menu');
    c.step(10);
    const d = (g.scene as NightScene).debug;
    const x = Math.round(d.map.pixelWidth * at);
    const y = groundAt(d, x);
    d.player.respawn(x, y);
    snap(d, x, y - 1);
    c.step(45);
  };
  /** Walk into night i's arena with the boss's page found and let the fight start. */
  const bossFight = (i: number, page: string) => {
    night(i, 0, [page]);
    const d = (g.scene as NightScene).debug;
    const a = d.map.objectsOfType('arena')[0];
    d.player.respawn(a.x + 24, a.y + 208);
    snap(d, a.x + 24, a.y);
    c.step(150);
  };
  /** A boss in its third phase (#76): `setup` runs once the phase has begun, then `frames` more pass. */
  const phaseThree = (i: number, page: string, frames: number, setup: (d: NightScene['debug']) => void = () => {}) => {
    bossFight(i, page);
    const d = (g.scene as NightScene).debug;
    d.player.invuln = 1e9;
    d.boss!.machine.damage(d.boss!.machine.hp - 3);
    setup(d);
    c.step(frames);
    d.player.invuln = 0;
  };
  /** Night i with every upgrade (#74), the player as `kid` standing at tile (tx, ty) and the camera on it. */
  const atGate = (i: number, kid: KidId, find: (d: NightScene['debug']) => [number, number], dx = 0) => {
    g.save.data.upgrades = ['ricochet', 'linger', 'pound', 'cling'];
    g.save.data.options.assist.hints = false; // the gate itself is the subject; hints have their own shots
    night(i, 0);
    const d = (g.scene as NightScene).debug;
    const [tx, ty] = find(d);
    d.player.respawn(tx * 16 + dx, (ty + 1) * 16);
    if (!d.player.wear(d.world, KIDS[kid])) throw new Error(`${kid} doesn't fit at ${tx},${ty}`);
    d.world.squad.swapTo(kid);
    snap(d, tx * 16 + 64, ty * 16);
    c.step(4);
    return d;
  };
  /** The first column of a part in night i (#72). */
  const partX = (i: number, part: unknown): number => {
    let tx = 0;
    for (const p of NIGHT_PARTS[NIGHTS[i].id]) {
      if (p === part) return tx;
      tx += (Array.isArray(p) ? p : p.rows)[0].length;
    }
    throw new Error('part not in night');
  };
  /** Night i as `kid`, standing at tile (tx, ty) of a vertical section, with the camera settled on them. */
  const inShaft = (i: number, kid: KidId, part: unknown, tx: number, ty: number, look = 0) => {
    night(i, 0);
    const d = (g.scene as NightScene).debug;
    const x = (partX(i, part) + tx) * 16;
    const y = d.map.pixelHeight - 480 + ty * 16;
    d.player.respawn(x, y);
    if (!d.player.wear(d.world, KIDS[kid])) throw new Error(`${kid} doesn't fit`);
    d.world.squad.swapTo(kid);
    d.player.invuln = 1e9;
    d.world.camera.snapTo(x, y - 16, 1);
    c.step(look ? 50 : 30);
    return d;
  };
  const tileWhere = (d: NightScene['debug'], kind: string): [number, number] => {
    for (let tx = 0; tx < d.map.width; tx++) for (let ty = 0; ty < d.map.height; ty++) if (d.map.kindAt(tx, ty) === kind) return [tx, ty];
    throw new Error(`no ${kind} tile`);
  };
  const objectAt = (d: NightScene['debug'], type: string): [number, number] => {
    const o = d.map.objectsOfType(type)[0];
    return [Math.floor(o.x / 16), Math.floor((o.y + o.h - 1) / 16)];
  };
  return {
    title: () => {
      g.replace(new TitleScene(g));
      c.step(120);
    },
    'title-menu': () => {
      // three slots (#75): one well along, one just started, one empty
      const m = new Map<string, string>();
      g.save = new SaveStore({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) });
      Object.assign(g.save.data, { nightsCleared: [1, 2, 3], pages: ['vampire', 'giant', 'wolfman', 'bat'], cards: ['card-count', 'card-ghost', 'card-crow'], keepsakes: ['cufflink'], playtime: 3 * 3600 + 25 * 60 + 9 });
      g.save.save();
      g.save.useSlot(2);
      Object.assign(g.save.data, { nightsCleared: [1], pages: ['vampire'], playtime: 22 * 60 + 41 });
      g.save.save();
      g.save.useSlot(1);
      g.replace(new TitleScene(g));
      c.step(30);
      c.press('menu');
      c.step(30);
    },
    // after midnight (#82): the post-game modes with records, the extras open, the sound test and the gallery
    'after-midnight': () => {
      done();
      g.save.data.records = { bossRush: 754.3, timeAttack: { night1: 241.6, night2: 310.2 }, midnight: { night1: 402.9 } };
      g.replace(new PostGameScene(g, { mode: 'timeAttack', night: 'night2', won: true, record: true, time: 310.2 }));
      c.step(20);
    },
    extras: () => {
      done();
      g.save.data.pages = MANUAL_PAGES.map((p) => p.id);
      g.replace(new PostGameScene(g));
      c.step(10);
      for (let i = 0; i < 3; i++) {
        c.press('down');
        c.step(2);
      }
      c.press('jump');
      c.step(10);
    },
    'sound-test': () => {
      done();
      g.replace(new PostGameScene(g));
      c.step(10);
      const st = new SoundTestScene(g);
      st.song = st.songs.indexOf('boss');
      st.layer = 2;
      st.row = 1;
      g.push(st);
      c.step(40);
    },
    gallery: () => {
      done();
      g.replace(new PostGameScene(g));
      c.step(10);
      const gal = new GalleryScene(g);
      gal.index = gal.entries.findIndex((e) => e.id === 'boss:invisible');
      g.push(gal);
      c.step(40);
    },
    'hub-after': () => {
      done();
      g.replace(new HubScene(g));
      c.step(60);
    },
    confirm: () => {
      g.replace(new TitleScene(g));
      c.step(20);
      g.push(new ConfirmScene(g, 'ERASE SLOT 1?', () => {}));
      c.step(20);
    },
    hub: () => {
      g.replace(new HubScene(g));
      c.step(60);
    },
    'hub-nights': () => {
      g.save.data.nightsCleared = [1, 2];
      // best ranks and cards (#75); Night 2 was cleared before ranks, so it keeps its star
      g.save.data.results = { night1: { rank: 'A', time: 241, cards: 2 } };
      g.save.data.cards = ['card-count', 'card-armour'];
      g.replace(new HubScene(g));
      c.step(20);
      c.press('jump');
      c.step(20);
    },
    'hub-squad': () => {
      g.save.data.kidsUnlocked = ['sling', 'garlic', 'big', 'little'];
      g.replace(new HubScene(g));
      c.step(20);
      c.press('down');
      c.step(2);
      c.press('jump');
      c.step(20);
    },
    // upgrades earned (#74): each kid's trick on the squad screen, keepsakes counted
    'hub-upgrades': () => {
      g.save.data.nightsCleared = [1, 2, 3, 4];
      g.save.data.upgrades = ['ricochet', 'linger', 'pound', 'cling'];
      g.save.data.keepsakes = ['cufflink', 'locket'];
      g.replace(new HubScene(g));
      c.step(20);
      c.press('down');
      c.step(2);
      c.press('jump');
      c.step(20);
    },
    'hub-keepsakes': () => {
      g.save.data.nightsCleared = [1, 2, 3, 4];
      g.save.data.keepsakes = ['cufflink', 'locket'];
      g.replace(new HubScene(g));
      c.step(20);
      c.press('jump');
      c.step(20);
    },
    results: () => {
      // Night 1's results screen (#75), once the rank has landed
      g.save.data.cards = ['card-count', 'card-armour'];
      g.save.data.results = { night1: { rank: 'B', time: 300, cards: 1 } };
      g.replace(new ResultsScene(g, NIGHTS[0], { time: 187.4, deaths: 1, pages: { found: 2, total: 3 }, cards: { found: 2, total: 3 }, silver: 3, assist: false }, 198, () => {}));
      c.step(100);
    },
    'night-card': () => {
      // a card turning on the ballroom's right balcony, and the popup for the last one taken (#75)
      night(0, 0);
      const d = (g.scene as NightScene).debug;
      const card = d.world.all<Card>('card').find((k) => k.id === 'card-armour')!;
      d.player.respawn(card.x - 40, card.y + 15);
      snap(d, card.x - 40, card.y);
      d.world.events.onCard?.('card-count');
      c.step(20);
    },
    coop: () => {
      // two players (#77): Ivy and Mo side by side on the graveyard path, numbered on the HUD
      g.save.data.options.coop = 'keys';
      g.save.data.kidsUnlocked = ['sling', 'garlic', 'big'];
      night(1, 0.12);
      const d = (g.scene as NightScene).debug;
      const p2 = (g.scene as NightScene).player2!;
      p2.respawn(d.player.x + 28, d.player.y + d.player.h);
      c.step(20);
    },
    'coop-stray': () => {
      // player two left behind off the left edge: the arrow in their colour, before the pull (#77)
      g.save.data.options.coop = 'keys';
      g.save.data.kidsUnlocked = ['sling', 'garlic', 'big'];
      night(1, 0.4);
      const d = (g.scene as NightScene).debug;
      const p2 = (g.scene as NightScene).player2!;
      p2.respawn(d.player.x - 420, groundAt(d, d.player.x - 420));
      c.step(4);
    },
    'story-night6': () => {
      g.replace(new StoryScene(g, [CHAPTERS['before-night6']], () => {}));
      c.step(140);
    },
    'story-upgrade': () => {
      g.replace(new StoryScene(g, [CHAPTERS['after-night3']], () => {}));
      c.step(10);
      c.press('jump');
      c.step(2);
      c.press('jump');
      c.step(200);
    },
    options: () => {
      g.replace(new HubScene(g));
      c.step(10);
      g.push(new OptionsScene(g));
      c.step(20);
    },
    manual: () => {
      g.save.data.pages = ['vampire', 'bat'];
      g.replace(new HubScene(g));
      c.step(10);
      g.push(new ManualScene(g));
      c.step(20);
    },
    // a field-notes page for a signature enemy (#73): the longest weakness text
    'manual-field': () => {
      g.save.data.pages = ['mumrat'];
      g.replace(new HubScene(g));
      c.step(10);
      g.push(new ManualScene(g, MANUAL_PAGES.findIndex((p) => p.id === 'mumrat')));
      c.step(20);
    },
    story: () => {
      g.replace(new StoryScene(g, [CHAPTERS.intro], () => {}));
      c.step(360);
    },
    night1: () => night(0, 0.3),
    night2: () => night(1, 0.45),
    night3: () => night(2, 0.6),
    night4: () => night(3, 0.3),
    night5: () => night(4, 0.5),
    // the hotel (#80): the lobby, then guests in the corridor (footprints and a floating teacup)
    night6: () => night(5, 0.12),
    'night6-guests': () => {
      night(5, 0.25);
      c.step(60);
    },
    boss: () => bossFight(2, 'wolfman'),
    'boss-count': () => bossFight(0, 'vampire'),
    'boss-gill': () => bossFight(4, 'gill'),
    'boss-invisible': () => {
      // floured by Mo's garlic: the only time you see him
      bossFight(5, 'invisible');
      const d = (g.scene as NightScene).debug;
      d.player.invuln = 1e9;
      const b = d.boss!;
      d.world.add(new StunCloud(b.centerX, b.centerY));
      c.step(30);
      d.player.invuln = 0;
    },
    // third phases (#76)
    'boss3-count': () =>
      phaseThree(0, 'vampire', 90, (d) => {
        c.step(70); // the candles go out
        (d.boss as VampireCount).candles[0].lit = true; // and Casey relights one
      }),
    'boss3-giant': () => phaseThree(1, 'giant', 150),
    'boss3-wolfman': () => phaseThree(2, 'wolfman', 110),
    'boss3-mummy': () =>
      phaseThree(3, 'mummy', 1, (d) => {
        for (let i = 0; i < 300 && !d.player.pinned; i++) c.step(1);
        c.step(20);
      }),
    'boss3-invisible': () => phaseThree(5, 'invisible', 120),
    'boss3-gill': () =>
      phaseThree(4, 'gill', 160, (d) => {
        d.player.respawn(d.boss!.arenaX + 13 * 16 + 4, d.map.objectsOfType('arena')[0].y + 80);
      }),
    pause: () => {
      night(0, 0.1);
      c.press('pause');
      c.step(20);
    },
    finale: () => {
      g.save.data.nightsCleared = [1, 2, 3, 4, 5, 6];
      g.replace(new NightScene(g, null));
      c.step(10);
      c.press('menu');
      c.step(60);
    },
    assist: () => {
      g.replace(new HubScene(g));
      c.step(10);
      g.push(new OptionsScene(g));
      c.step(5);
      g.push(new AssistScene(g));
      c.press('down');
      c.press('right');
      c.step(10);
    },
    'swap-picker': () => {
      night(0, 0.1);
      c.hold('swap', 30);
      c.press('right');
      c.step(2);
    },
    'hud-assist': () => {
      Object.assign(g.save.data.options.assist, { extraHearts: true, infiniteLives: true, captions: true });
      night(1, 0.45);
      audio.play('thunder');
      c.step(10);
    },
    hint: () => {
      // stand at Night 1's vent as Casey until the hint comes up (#79)
      night(0, 0);
      const d = (g.scene as NightScene).debug;
      const [vtx, vty] = tileWhere(d, 'vent');
      const vx = vtx * 16;
      d.player.respawn(vx - 40, band(vty * 16) + 208);
      snap(d, vx - 40, vty * 16);
      d.player.invuln = 1e9; // the rats would rather it were a death hint
      c.step(46 * 60);
      d.player.invuln = 0; // and stop the invulnerable flicker for the picture
    },
    // set pieces (#71): each placed by finding its object or tiles in the level
    // upgrade gates (#74)
    'gate-latch': () => {
      // Casey shoots the wall behind the latch; the shot comes back and the bars lift
      atGate(0, 'sling', (d) => objectAt(d, 'latch'), 40);
      c.hold('left', 2);
      c.release('left');
      c.press('action');
      c.step(30);
    },
    'gate-curtain': () => {
      // Mo's lingering cloud: the bats circle while she walks through
      const d = atGate(1, 'garlic', (d) => tileWhere(d, 'curtain'), -18);
      c.hold('right', 2);
      c.release('right');
      c.press('action');
      for (let i = 0; i < 90 && !d.world.entities.some((e) => e instanceof BatCurtain && e.open); i++) c.step(1);
      c.hold('right', 24);
      c.release('right');
    },
    'gate-cellar': () => {
      // Bruno's ground pound, just through the cracked floor
      const d = atGate(0, 'big', (d) => {
        const [tx, ty] = tileWhere(d, 'brittle');
        return [tx, ty - 1]; // standing on it
      }, 1);
      c.press('jump');
      c.hold('jump', 12);
      c.release('jump');
      c.press('down');
      for (let i = 0; i < 60 && d.player.pounding; i++) c.step(1);
      c.step(3);
    },
    'gate-shaft': () => {
      // Pip clinging halfway up the mausoleum chimney
      const d = atGate(1, 'little', (d) => objectAt(d, 'shaft'), 2);
      d.player.respawn(d.player.x, d.player.y + d.player.h - 5 * 16);
      c.hold('left', 20);
      c.release('left');
    },
    // vertical sections (#72): mid-climb, so the shot spans the seam between two screens
    'vertical-attic': () => {
      inShaft(0, 'little', P.MN_ATTIC, 7, 18);
    },
    'vertical-shaft': () => {
      const d = inShaft(3, 'sling', P.SW_SHAFT, 4, 17);
      c.hold('up', 30);
      c.release('up');
      d.player.invuln = 0;
    },
    'vertical-drop': () => {
      // the outflow, looking down from a ledge at the surging channel below
      const d = inShaft(4, 'big', P.DR_DROP, 6, 17);
      c.hold('down', 50);
      d.player.invuln = 0;
    },
    'set-stairs': () => {
      night(0, 0);
      const d = (g.scene as NightScene).debug;
      const [ctx, cty] = tileWhere(d, 'crumble');
      const x = ctx * 16;
      d.player.respawn(x + 52, band(cty * 16) + 150);
      snap(d, x + 120, cty * 16);
      c.step(24);
    },
    'set-ballroom': () => {
      night(0, 0);
      const d = (g.scene as NightScene).debug;
      const ch = d.world.find<Chandelier>('chandelier')!;
      d.player.respawn(ch.x - 60, band(ch.cy) + 140);
      snap(d, ch.x + 40, ch.cy);
      c.step(10);
      ch.hit(d.world);
      c.step(40);
    },
    'set-fog': () => {
      night(1, 0);
      const d = (g.scene as NightScene).debug;
      const fog = d.world.find<Fog>('fog')!;
      d.player.respawn(fog.x + 90, band(fog.y) + 200);
      snap(d, fog.x + 140, fog.y);
      d.player.invuln = 1e9;
      c.step(20);
      d.player.invuln = 0;
    },
    'set-sprinklers': () => {
      night(2, 0);
      const d = (g.scene as NightScene).debug;
      const sp = d.world.all<Sprinkler>('sprinkler');
      d.player.respawn(sp[1].x - 24, band(sp[1].y) + 200);
      snap(d, sp[1].x + 40, sp[1].y);
      for (const s of sp) s.t = Sprinkler.OFF + Sprinkler.WARN + 0.3;
      c.step(12);
    },
    'set-flood': () => {
      night(3, 0);
      const d = (g.scene as NightScene).debug;
      const f = d.world.find<Flood>('flood')!;
      d.player.respawn(f.x + 150, band(f.y) + 120);
      snap(d, f.x + 200, f.y);
      d.player.invuln = 1e9;
      c.step(150);
      d.player.invuln = 0;
    },
    'set-surge': () => {
      night(4, 0);
      const d = (g.scene as NightScene).debug;
      const s = d.world.all<Surge>('surge')[1]; // the channel's, not the outflow's (#72)
      d.player.respawn(s.x + 112, band(s.y) + 100);
      snap(d, s.x + 150, s.y);
      s.t = Surge.CALM + Surge.WARN + Surge.FLOOD / 2 - 10 / 60;
      c.step(10);
    },
    // signature enemies (#73), each caught mid-move in its own night
    'enemy-armour': () => {
      night(0, 0);
      const d = (g.scene as NightScene).debug;
      const a = d.world.entities.find((e): e is Armour => e instanceof Armour)!;
      d.player.respawn(a.x - 70, a.y);
      snap(d, a.x - 20, a.y);
      d.player.invuln = 1e9;
      a.wake(d.world);
      c.step(50);
      d.player.invuln = 0;
    },
    'enemy-ghost': () => {
      night(1, 0);
      const d = (g.scene as NightScene).debug;
      const gh = d.world.entities.find((e): e is Ghost => e instanceof Ghost)!;
      d.player.respawn(gh.x - 50, band(gh.y) + 200);
      snap(d, gh.x - 20, gh.y);
      d.player.invuln = 1e9;
      c.step(20);
      gh.revealed = 2;
      c.step(2);
      d.player.invuln = 0;
    },
    'enemy-crow': () => {
      night(2, 0);
      const d = (g.scene as NightScene).debug;
      const cr = d.world.entities.find((e): e is Crow => e instanceof Crow)!;
      d.player.respawn(cr.x + 70, cr.y + 40);
      snap(d, cr.x + 40, cr.y);
      d.player.invuln = 1e9;
      c.step(24 + 30);
      snap(d, cr.x + 40, cr.y);
      c.step(1);
      d.player.invuln = 0;
    },
    'enemy-mumrat': () => {
      night(3, 0);
      const d = (g.scene as NightScene).debug;
      const m = d.world.entities.find((e): e is MumRat => e instanceof MumRat)!;
      d.player.respawn(m.x - 60, m.y - 8);
      snap(d, m.x, m.y);
      d.player.invuln = 1e9;
      c.step(10);
      m.hit(d.world, 'pebble', 1, m.x - 10);
      c.step(20);
      d.player.invuln = 0;
    },
    'enemy-eel': () => {
      night(4, 0);
      const d = (g.scene as NightScene).debug;
      const eel = d.world.entities.find((e): e is Eel => e instanceof Eel)!;
      d.player.respawn(eel.x - 36, band(eel.y) + 150);
      snap(d, eel.x + 30, eel.y);
      d.player.invuln = 1e9;
      c.step(60);
      d.player.invuln = 0;
    },
    'game-over': () => {
      night(0, 0.1);
      g.push(new GameOverScene(g, () => {}));
      c.step(20);
    },
    win: () => {
      g.replace(new WinScene(g));
      c.step(120);
    },
  };
}

class Capturer {
  private src: Set<Action>;
  constructor(public game: Game) {
    this.src = game.input.addSource();
  }
  reset(): void {
    seedRandom(1);
    clock.freeze(0);
    const g = this.game;
    this.src.clear();
    while (g.stack.length) g.pop();
    g.save = new SaveStore(null);
    captions.clear();
    g.renderer.fader.start(0);
    g.idle = 0;
  }
  /** Hold `a` for `frames` ticks and keep holding it (release with `release`). */
  hold(a: Action, frames: number): void {
    this.src.add(a);
    this.step(frames);
  }
  release(a: Action): void {
    this.src.delete(a);
  }
  /** Hold `a` for one tick. */
  press(a: Action): void {
    this.src.add(a);
    this.step(1);
    this.src.delete(a);
  }
  step(frames: number): void {
    for (let i = 0; i < frames; i++) {
      this.game.update(DT);
      clock.advance(DT);
      this.game.renderer.fader.tick(DT);
    }
  }
  frame(): Shot {
    const r = this.game.renderer;
    r.textLog = [];
    const drawn = new Map<string, { name: string; pal: SpritePalette }>();
    r.atlas.onGet = (s, p) => drawn.set(`${s.name}|${p.join(',')}`, { name: s.name, pal: p });
    this.game.draw(1);
    r.present(0);
    r.atlas.onGet = null;
    const problems: string[] = [];
    // every sprite drawn must be in the art registry with the palette it was drawn in (#63)
    for (const { name, pal } of drawn.values()) if (!isRegisteredPair(name, pal)) problems.push(`sprite '${name}' drawn in unregistered palette ${pal.slice(1).join(' ')}`);
    for (const t of r.textLog) {
      if (!contains(SAFE, t)) problems.push(`'${t.text}' at ${t.x},${t.y} (${t.w}×${t.h}) is outside the safe area`);
      const missing = [...t.text].filter((ch) => ch !== ' ' && !hasGlyph(ch) && !(t.face === 'bold' && displayGlyph(ch)));
      if (missing.length) problems.push(`'${t.text}' has no glyph for ${missing.map((c) => `'${c}'`).join(', ')}`);
    }
    r.textLog = null;
    return { png: r.buffer.toDataURL('image/png'), problems };
  }
}

export function installCapture(game: Game): CaptureApi {
  const c = new Capturer(game);
  const table = shotTable(c);
  return {
    shots: Object.keys(table),
    shoot(name: string): Shot {
      const setup = table[name];
      if (!setup) throw new Error(`No capture shot '${name}'`);
      c.reset();
      setup();
      return c.frame();
    },
  };
}
