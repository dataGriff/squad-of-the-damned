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
import { NIGHTS } from './game/levels/nights';
import { MANUAL_PAGES } from './game/manual';
import { Chandelier, Flood, Fog, Sprinkler, Surge } from './game/setpieces';
import { Armour, Crow, Eel, Ghost, MumRat } from './game/enemies/signature';
import type { VampireCount } from './game/bosses';
import { BatCurtain } from './game/gates';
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
  const night = (i: number, at: number, pages: string[] = []) => {
    g.save.data.pages = pages;
    g.replace(new NightScene(g, NIGHTS[i]));
    c.step(10);
    c.press('menu');
    c.step(10);
    const d = (g.scene as NightScene).debug;
    const x = Math.round(d.map.pixelWidth * at);
    d.player.respawn(x, 208);
    d.world.camera.snapTo(x, 120, 1);
    c.step(45);
  };
  /** Walk into night i's arena with the boss's page found and let the fight start. */
  const bossFight = (i: number, page: string) => {
    night(i, 0, [page]);
    const d = (g.scene as NightScene).debug;
    const a = d.map.objectsOfType('arena')[0];
    d.player.respawn(a.x + 24, 208);
    d.world.camera.snapTo(a.x + 24, 120, 1);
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
    d.world.camera.snapTo(tx * 16 + 64, 120, 1);
    c.step(4);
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
      g.save.data.nightsCleared = [1];
      g.replace(new TitleScene(g));
      c.step(30);
      c.press('menu');
      c.step(30);
    },
    confirm: () => {
      g.replace(new TitleScene(g));
      c.step(20);
      g.push(new ConfirmScene(g, 'ERASE SAVE AND START OVER?', () => {}));
      c.step(20);
    },
    hub: () => {
      g.replace(new HubScene(g));
      c.step(60);
    },
    'hub-nights': () => {
      g.save.data.nightsCleared = [1, 2];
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
    boss: () => bossFight(2, 'wolfman'),
    'boss-count': () => bossFight(0, 'vampire'),
    'boss-gill': () => bossFight(4, 'gill'),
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
    'boss3-gill': () =>
      phaseThree(4, 'gill', 160, (d) => {
        d.player.respawn(d.boss!.arenaX + 13 * 16 + 4, 80);
      }),
    pause: () => {
      night(0, 0.1);
      c.press('pause');
      c.step(20);
    },
    finale: () => {
      g.save.data.nightsCleared = [1, 2, 3, 4, 5];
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
      let vx = 0;
      for (let tx = 0; tx < d.map.width && !vx; tx++) if (d.map.kindAt(tx, 12) === 'vent' || d.map.kindAt(tx, 13) === 'vent') vx = tx * 16;
      d.player.respawn(vx - 40, 208);
      d.world.camera.snapTo(vx - 40, 120, 1);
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
    'set-stairs': () => {
      night(0, 0);
      const d = (g.scene as NightScene).debug;
      let x = 0;
      for (let tx = 0; tx < d.map.width && !x; tx++) if (d.map.kindAt(tx, 11) === 'crumble') x = tx * 16;
      d.player.respawn(x + 52, 150);
      d.world.camera.snapTo(x + 120, 120, 1);
      c.step(24);
    },
    'set-ballroom': () => {
      night(0, 0);
      const d = (g.scene as NightScene).debug;
      const ch = d.world.find<Chandelier>('chandelier')!;
      d.player.respawn(ch.x - 60, 140);
      d.world.camera.snapTo(ch.x + 40, 120, 1);
      c.step(10);
      ch.hit(d.world);
      c.step(40);
    },
    'set-fog': () => {
      night(1, 0);
      const d = (g.scene as NightScene).debug;
      const fog = d.world.find<Fog>('fog')!;
      d.player.respawn(fog.x + 90, 200);
      d.world.camera.snapTo(fog.x + 140, 120, 1);
      d.player.invuln = 1e9;
      c.step(20);
      d.player.invuln = 0;
    },
    'set-sprinklers': () => {
      night(2, 0);
      const d = (g.scene as NightScene).debug;
      const sp = d.world.all<Sprinkler>('sprinkler');
      d.player.respawn(sp[1].x - 24, 200);
      d.world.camera.snapTo(sp[1].x + 40, 120, 1);
      for (const s of sp) s.t = Sprinkler.OFF + Sprinkler.WARN + 0.3;
      c.step(12);
    },
    'set-flood': () => {
      night(3, 0);
      const d = (g.scene as NightScene).debug;
      const f = d.world.find<Flood>('flood')!;
      d.player.respawn(f.x + 150, 120);
      d.world.camera.snapTo(f.x + 200, 120, 1);
      d.player.invuln = 1e9;
      c.step(150);
      d.player.invuln = 0;
    },
    'set-surge': () => {
      night(4, 0);
      const d = (g.scene as NightScene).debug;
      const s = d.world.find<Surge>('surge')!;
      d.player.respawn(s.x + 112, 100);
      d.world.camera.snapTo(s.x + 150, 120, 1);
      s.t = Surge.CALM + Surge.WARN + Surge.FLOOD / 2 - 10 / 60;
      c.step(10);
    },
    // signature enemies (#73), each caught mid-move in its own night
    'enemy-armour': () => {
      night(0, 0);
      const d = (g.scene as NightScene).debug;
      const a = d.world.entities.find((e): e is Armour => e instanceof Armour)!;
      d.player.respawn(a.x - 70, a.y);
      d.world.camera.snapTo(a.x - 20, 120, 1);
      d.player.invuln = 1e9;
      a.wake(d.world);
      c.step(50);
      d.player.invuln = 0;
    },
    'enemy-ghost': () => {
      night(1, 0);
      const d = (g.scene as NightScene).debug;
      const gh = d.world.entities.find((e): e is Ghost => e instanceof Ghost)!;
      d.player.respawn(gh.x - 50, 200);
      d.world.camera.snapTo(gh.x - 20, 120, 1);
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
      d.world.camera.snapTo(cr.x + 40, 120, 1);
      d.player.invuln = 1e9;
      c.step(24 + 30);
      d.world.camera.snapTo(cr.x + 40, 120, 1);
      c.step(1);
      d.player.invuln = 0;
    },
    'enemy-mumrat': () => {
      night(3, 0);
      const d = (g.scene as NightScene).debug;
      const m = d.world.entities.find((e): e is MumRat => e instanceof MumRat)!;
      d.player.respawn(m.x - 60, m.y - 8);
      d.world.camera.snapTo(m.x, 120, 1);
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
      d.player.respawn(eel.x - 36, 150);
      d.world.camera.snapTo(eel.x + 30, 120, 1);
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
