/**
 * A night (#31, #33, #28): loads the level, runs the world, handles the boss
 * arena, checkpoints, lives/continue, the finale timer and the demo autopilot.
 */
import { musicIntensity } from '../adaptive';
import { Camera, type Look } from '../../engine/camera';
import { Particles } from '../../engine/particles';
import { TileMap, levelToTiled, type MapObject } from '../../engine/tilemap';
import type { Renderer } from '../../engine/render';
import { SCREEN_H, SCREEN_W, TILE } from '../../engine/constants';
import { audio } from '../../engine/audio';
import { Game, type Scene } from './scene';
import { LEVEL_JSON } from '../levels';
import { NIGHTS, rushStage, type NightDef } from '../levels/nights';
import { MIDNIGHT, type PostMode, type RunEnd } from '../postgame';
import { World, type Entity } from '../world';
import { Player } from '../player';
import { KIDS, KID_ORDER, Squad, type KidId } from '../squad';
import { KID_PORTRAITS, PORTRAIT_DIM_PAL } from '../art/kids';
import { SILHOUETTE_PAL } from '../art/common';
import { spawnObject, Sluice, Portal, Seal, Lamp, Exit } from '../objects';
import { spawnEnemy, Bat } from '../enemies/fodder';
import { spawnBoss } from '../bosses';
import type { Boss } from '../bosses/base';
import { tileSprite, type Theme } from '../art/tiles';
import { drawBackdrop, drawForeground, Storm } from '../backdrop';
import { placeProps, type PlacedProp } from '../dressing';
import { maskAt } from '../art/autotiles';
import { hash2 } from '../../engine/pixelart';
import { SONGS } from '../music';
import { drawHud } from '../hud';
import { PAGE_BY_ID } from '../manual';
import { GameOverScene, HubScene, PauseScene, WinScene } from './ui';
import { StoryScene } from './story';
import { Card, CARDS, nightCards } from '../cards';
import { ResultsScene } from './results';
import { Tether, coopFocus } from '../coop';
import { assistActive, bestTime } from '../../engine/save';
import { parTime, type RunResult } from '../results';
import { CHAPTERS, afterChapter } from '../story';
import { write, wrapTo } from '../design/type';
import { HintTracker, findGates, type Hint } from '../hints';
import { CrumbleFloors } from '../setpieces';
import { Keepsake, findCurtains } from '../gates';
import { KEEPSAKES } from '../upgrades';
import { HUD_H } from '../hud';
import { prompt } from '../ui/prompt';
import { SAFE } from '../design/layout';
import { panel } from '../ui/panel';
import { captions } from '../captions';

export interface NightOpts {
  demo?: boolean;
  /** A post-game mode (#82). */
  mode?: PostMode;
  /** The boss rush so far: which stage, the shared hearts and the time. */
  rush?: { stage: number; hp: number; time: number };
  /** Where a post-game run goes when it ends, and how it went. */
  onDone?: (end: RunEnd) => void;
}

interface ArenaDef {
  x: number;
  y: number;
  w: number;
  h: number;
  boss: string;
  bossX: number;
  bossY: number;
  started: boolean;
  cleared: boolean;
}

const CRUMBLE_GID = 16;
const PHANTOM_GID = 17;
/** Seconds phantom platforms stay visible after a lightning strike (#71). */
const LIT_TIME = 1.6;
/** How long a hint stays up (#79). */
const HINT_TIME = 6;
/** Hold swap this long to open the kid picker (#78). */
const PICKER_HOLD = 0.3;

export class NightScene implements Scene {
  /** The attract demo isn't play time (#75). */
  get playtime(): boolean {
    return !this.opts.demo;
  }
  /** Assist game speed slows nights (#78). */
  slowable = true;
  private map!: TileMap;
  private world!: World;
  private player!: Player;
  private camera = new Camera();
  private particles = new Particles();
  private squad!: Squad;
  private arenas: ArenaDef[] = [];
  private boss: Boss | null = null;
  private lives = 3;
  /** Hints for when the player seems stuck (#79); one tracker per night, kept across respawns. */
  private hints: HintTracker | null = null;
  /** The hint on screen and how long it has left. */
  private bubble: { hint: Hint; t: number } | null = null;
  /** Crumbling floors in motion (#71). */
  private crumbles = new CrumbleFloors();
  /** Seconds the swap button has been held (#78). */
  private swapHeld = 0;
  /** The swap picker's highlighted kid (index in KID_ORDER), or null when closed. */
  private picker: number | null = null;
  private checkpoint = -1;
  /** Cards picked up this run (#75). */
  private cardsThisRun = new Set<string>();
  /** Seconds in play and deaths this run, for the results (#75). */
  runTime = 0;
  /** Player two in co-op (#77). */
  player2: Player | null = null;
  /** Brings a player left off screen back to the other (#77). */
  readonly tether = new Tether<Player>(2);
  deathsThisRun = 0;
  private state: 'intro' | 'play' | 'dying' | 'cleared' | 'midnight' = 'intro';
  private stateT = 0;
  private timer: number | null = null;
  private pagePopup: string | null = null;
  private popupT = 0;
  private popupTitle: string | undefined;
  private theme: Theme = 'suburb';
  private demoSrc: Set<import('../../engine/input').Action> | null = null;
  private demoT = 0;
  private drainT = -1;
  private portalSpawn = 0;
  private id: string;
  heatmap = false;
  private props: PlacedProp[] = [];
  /** Lightning over the graveyard and the storm drain (#54). */
  private storm = new Storm();

  constructor(private game: Game, private night: NightDef | null, private opts: NightOpts = {}) {
    this.id = night ? night.id : 'finale';
    // the rush is one go with no continues; midnight mode keeps three lives but no lamps (#82)
    if (opts.mode === 'rush') this.lives = 0;
    this.load();
  }

  get mode(): PostMode | undefined {
    return this.opts.mode;
  }

  private load(): void {
    const json = this.opts.mode === 'rush' && this.night ? levelToTiled(rushStage(this.night)) : LEVEL_JSON[this.id];
    this.map = new TileMap(json);
    this.theme = this.map.theme as Theme;
    this.props = placeProps(this.map, this.theme);
    const save = this.game.save.data;
    const kids = save.kidsUnlocked as KidId[];
    this.squad = new Squad(kids, Math.max(save.silver, 3), this.squad?.active);
    if (save.options.assist.extraHearts) this.squad.maxHp = this.squad.hp = this.squad.maxHp + 2;
    if (this.opts.mode === 'midnight') this.squad.maxHp = this.squad.hp = Math.max(1, kids.length * MIDNIGHT.heartsPerKid);
    if (this.opts.rush) this.squad.hp = Math.min(this.squad.maxHp, this.opts.rush.hp);
    this.particles = new Particles();
    this.particles.reduced = save.options.reducedFlash;
    this.camera = new Camera();
    this.camera.reducedMotion = save.options.reducedFlash;
    this.camera.bounds = { x: 0, y: 0, w: this.map.pixelWidth, h: Math.max(SCREEN_H, this.map.pixelHeight) };
    this.world = new World(this.map, this.camera, this.particles, this.squad, this.game.save, this.game.input, this.events(), this.id);
    if (this.opts.mode === 'midnight') this.world.enemyPace = MIDNIGHT.enemyPace;
    const start = this.map.objectsOfType('player')[0];
    const lamps = this.map.objectsOfType('lamp');
    let sx = start ? start.x : 32;
    let sy = start ? start.y + start.h : 200;
    if (this.checkpoint >= 0) {
      const lamp = lamps.find((l) => Number(l.props.index ?? l.id) === this.checkpoint);
      if (lamp) {
        sx = lamp.x;
        sy = lamp.y + lamp.h;
      }
    }
    this.player = new Player(sx, sy, this.squad.kid);
    this.player.worldRef = this.world;
    this.player.holdToJump = save.options.holdToJump;
    this.player.reducedFlash = save.options.reducedFlash;
    this.world.player = this.player;
    this.world.add(this.player);
    // co-op (#77): player two wears the next kid along, starting beside player one
    this.player2 = null;
    this.tether.reset();
    if (save.options.coop !== 'off' && !this.opts.demo && this.squad.unlocked.length > 1) {
      const u = this.squad.unlocked;
      const p2 = new Player(sx + 14, sy, KIDS[u[(u.indexOf(this.squad.active) + 1) % u.length]]);
      p2.p2 = true;
      p2.input = this.game.input2;
      p2.worldRef = this.world;
      p2.holdToJump = save.options.holdToJump;
      p2.reducedFlash = save.options.reducedFlash;
      this.world.player2 = p2;
      this.world.add(p2);
      this.player2 = p2;
    }
    this.arenas = [];
    this.boss = null;
    this.world.bossActive = null;
    for (const o of this.map.objects) this.spawn(o);
    for (const c of findCurtains(this.map)) this.world.add(c);
    for (const a of this.arenas) this.camera.lockZones.push({ x: a.x, y: a.y, w: a.w, h: a.h });
    // mark already-lit lamps
    for (const l of this.world.all<Lamp>('lamp')) if (l.index <= this.checkpoint) l.lit = true;
    // the Gill arena's water surface (row 10); only the boss and the drain care
    if (this.map.props.water) this.world.waterLevel = (this.map.height - 5) * TILE;
    this.camera.snapTo(this.player.centerX, this.player.centerY, 1);
    this.timer = this.finaleSeconds();
    this.crumbles.clear();
    if (!this.hints) {
      const tiles: { kind: string; x: number; y: number }[] = [];
      for (let ty = 0; ty < this.map.height; ty++) for (let tx = 0; tx < this.map.width; tx++) tiles.push({ kind: this.map.kindAt(tx, ty), x: tx * TILE + 8, y: ty * TILE + 8 });
      this.hints = new HintTracker(findGates(tiles, this.map.objects), [...this.game.save.data.upgrades]);
    }
    this.state = 'intro';
    this.stateT = 0;
    this.drainT = -1;
    this.game.renderer.fader.start(0.3);
    if (this.opts.demo && !this.demoSrc) this.demoSrc = this.game.input.addSource();
  }

  private spawn(o: MapObject): void {
    if (o.type === 'player') return;
    if (o.type === 'arena') {
      const bossObj = this.map.objects.find((b) => b.type === 'boss' && b.x >= o.x && b.x < o.x + o.w);
      this.arenas.push({ x: o.x, y: o.y, w: o.w, h: o.h, boss: String(o.props.boss ?? 'none'), bossX: bossObj ? bossObj.x : o.x + o.w / 2, bossY: bossObj ? bossObj.y + bossObj.h : o.y + 208, started: false, cleared: false });
      return;
    }
    if (o.type === 'boss') return;
    if (o.type === 'lamp' && this.opts.mode === 'midnight' && !MIDNIGHT.lamps) return; // no checkpoints at midnight (#82)
    const enemy = spawnEnemy(o.type, o.x, o.y);
    if (enemy) {
      this.world.add(enemy);
      return;
    }
    const obj = spawnObject(o, this.night?.page ?? 'vampire');
    if (obj) {
      // pages already collected don't respawn
      if (obj.kind === 'page' && this.game.save.hasPage((obj as unknown as { pageId: string }).pageId)) return;
      if (obj instanceof Keepsake && this.game.save.data.keepsakes.includes(obj.id)) return;
      if (obj instanceof Card && this.game.save.data.cards.includes(obj.id)) return;
      this.world.add(obj);
    }
  }

  private events() {
    return {
      onPlayerDeath: () => {
        this.deathsThisRun++;
        this.state = 'dying';
        this.stateT = 0;
        const p = this.player;
        const page = this.boss ? PAGE_BY_ID[this.boss.id] : undefined;
        const boss = this.boss ? { id: this.boss.id, name: this.boss.name, hasPage: this.game.save.hasPage(this.boss.id), weakness: page ? page.weaknessText : '' } : undefined;
        const hazard = [-2, -1, 0, 1, 2].some((dx) => [-1, 0, 1].some((dy) => ['spike', 'water'].includes(this.map.kindAtPx(p.centerX + dx * TILE, p.centerY + dy * TILE))));
        this.showHint(this.hints?.death(p.centerX, p.centerY, this.squad.active, { boss, hazard }) ?? null);
      },
      onBossShrug: (id: string, name: string, pageMissing: boolean) => {
        this.showHint(this.hints?.shrug(id, name, pageMissing, this.player.centerX, this.player.centerY) ?? null);
      },
      onLevelComplete: () => {
        this.state = 'cleared';
        this.stateT = 0;
        audio.playSong(SONGS.win);
        audio.play('clear');
        if (this.night) this.game.save.clearNight(this.night.number);
        this.game.save.data.silver = this.squad.silver;
        this.game.save.save();
      },
      onBossDefeated: (_id: string) => {
        this.world.bossActive = null;
        for (const a of this.arenas) if (a.started && !a.cleared) {
          a.cleared = true;
          this.setArenaWalls(a, false);
        }
        this.boss = null;
        this.camera.lockZones = [];
        if (this.opts.mode === 'rush') {
          // straight on to the next boss (#82): no exit door to walk to
          this.state = 'cleared';
          this.stateT = 0;
          audio.play('clear');
          return;
        }
        audio.playSong(SONGS[this.night?.song ?? 'finale']);
      },
      onPage: (id: string) => {
        if (this.game.save.addPage(id)) {
          this.pagePopup = PAGE_BY_ID[id]?.creature ?? id;
          this.popupTitle = undefined;
          this.popupT = 3;
        }
      },
      onKeepsake: (id: string) => {
        if (this.game.save.addKeepsake(id)) {
          this.pagePopup = KEEPSAKES[id]?.name ?? id;
          this.popupTitle = 'KEEPSAKE FOUND!';
          this.popupT = 3;
        }
      },
      onCard: (id: string) => {
        if (this.game.save.addCard(id)) {
          const n = this.night ? nightCards(this.night.number) : [];
          this.cardsThisRun.add(id);
          this.pagePopup = CARDS[id]?.name ?? id;
          this.popupTitle = `CARD FOUND! ${n.filter((c) => this.game.save.data.cards.includes(c)).length}/${n.length}`;
          this.popupT = 3;
        }
      },
      onCheckpoint: (index: number) => {
        this.checkpoint = index;
        this.squad.heal(6);
        this.game.save.data.checkpoints[this.id] = index;
        this.game.save.data.silver = this.squad.silver;
        this.game.save.save();
      },
      onSeal: (count: number, total: number) => {
        if (count >= total) {
          const portal = this.world.find<Portal>('portal');
          if (portal) {
            portal.closing = 2;
            audio.play('portal');
            this.camera.shake(4, 1);
          }
          this.state = 'cleared';
          this.stateT = 0;
        }
      },
    };
  }

  private setArenaWalls(a: ArenaDef, closed: boolean): void {
    const tx0 = Math.floor(a.x / TILE);
    const tx1 = tx0 + Math.floor(a.w / TILE) - 1;
    const row0 = Math.floor(a.y / TILE); // the arena's top row: it is the level's bottom screen (#72)
    for (const ty of [row0 + 11, row0 + 12]) {
      for (const tx of [tx0, tx1]) {
        if (this.map.kindAt(tx, ty) === 'solid' && !closed) this.map.setTile(tx, ty, 0);
        else if (closed) this.map.setTile(tx, ty, 14);
        this.particles.burst(tx * TILE + 8, ty * TILE + 8, 'lightGrey', 4, 50);
      }
    }
  }

  enter(): void {
    audio.playSong(SONGS[this.night?.song ?? 'finale']);
  }
  exit(): void {
    if (this.demoSrc) this.demoSrc.clear();
  }

  private quitToHub(): void {
    this.game.save.data.silver = this.squad.silver;
    this.game.save.save();
    this.game.replace(new HubScene(this.game));
  }

  update(dt: number): void {
    const input = this.game.input;
    if (this.opts.demo) {
      if (this.game.idle === 0 && this.demoT > 0.5) {
        // any real key ends the demo
        this.game.pop();
        return;
      }
      this.drive(dt);
    }
    this.stateT += dt;
    if (this.popupT > 0) this.popupT -= dt;
    switch (this.state) {
      case 'intro':
        if (this.stateT > 2 || input.pressed('menu')) this.state = 'play';
        this.player.update(this.world, 0);
        return;
      case 'dying':
        this.world.particles.update(dt);
        if (this.stateT > 1.6) {
          if (this.opts.demo && this.lives === 0) {
            this.game.pop(); // attract mode never shows the game-over menu
            return;
          }
          if (this.opts.mode === 'rush' || (this.opts.mode && this.lives === 0 && !this.game.save.data.options.assist.infiniteLives)) {
            this.endRun(false);
            return;
          }
          if (this.lives > 0 || this.game.save.data.options.assist.infiniteLives) {
            if (!this.game.save.data.options.assist.infiniteLives) this.lives--;
            this.load();
          } else {
            this.game.push(new GameOverScene(this.game, () => {
              this.lives = 3;
              this.load();
              this.game.pop();
              audio.playSong(SONGS[this.night?.song ?? 'finale']);
            }));
            this.state = 'intro';
            this.stateT = 0;
          }
        }
        return;
      case 'cleared':
        this.world.update(dt);
        this.camera.update(this.player.centerX, this.player.centerY, this.player.facing, dt);
        if (this.opts.mode && this.stateT > (this.opts.mode === 'rush' ? 2 : 3.5)) {
          this.endRun(true);
          return;
        }
        if (this.stateT > 3.5) {
          // the after-night chapter (or the ending) plays once (#57)
          const ch = afterChapter(this.night ? this.night.number : null);
          const next = () => (this.night ? this.quitToHub() : this.game.replace(new WinScene(this.game)));
          const after = () => {
            if (ch && !this.game.save.data.storySeen.includes(ch)) {
              this.game.save.data.silver = this.squad.silver;
              this.game.replace(new StoryScene(this.game, [CHAPTERS[ch]], next));
            } else next();
          };
          // a night shows its results first (#75); the finale goes straight to the ending
          if (this.night && !this.opts.demo) this.game.replace(new ResultsScene(this.game, this.night, this.result(), parTime(this.map.width), after));
          else after();
        }
        return;
      case 'midnight':
        if (this.stateT > 2.5) {
          this.timer = this.finaleSeconds();
          this.load();
          this.state = 'play';
        }
        return;
    }
    // swap picker (#78): tapping swap cycles kids (player.ts); holding it opens a picker
    if (this.picker !== null) {
      this.updatePicker();
      return;
    }
    if (input.isDown('swap') && !this.opts.demo) {
      this.swapHeld += dt;
      if (this.swapHeld >= PICKER_HOLD) {
        this.picker = Math.max(0, KID_ORDER.indexOf(this.squad.active));
        audio.play('menu');
      }
    } else this.swapHeld = 0;
    if (input.pressed('pause') && !this.opts.demo) {
      audio.play('menu');
      this.game.push(new PauseScene(this.game, () => this.quitToHub()));
      return;
    }
    this.runTime += dt; // in play only: not the intro, pauses, deaths or the results (#75)
    // boss arena trigger
    for (const a of this.arenas) {
      if (!a.started && a.boss !== 'none' && this.player.centerX > a.x + 24 && this.player.centerX < a.x + a.w && this.player.centerY > a.y && this.player.centerY < a.y + a.h) {
        a.started = true;
        this.boss = spawnBoss(a.boss, a.bossX, a.bossY);
        if (this.game.save.data.options.assist.halfBossHits) this.boss?.scaleHp(0.5);
        if (this.boss) {
          this.boss.arenaX = a.x;
          this.boss.arenaW = a.w;
          (this.boss as unknown as { arenaTop: number }).arenaTop = a.y;
          this.world.add(this.boss);
          this.world.bossActive = a.boss;
          // midnight mode (#82): straight into the last phase once the intro is over
          if (this.opts.mode === 'midnight' && MIDNIGHT.bossesStartFinal) this.boss.startFinal = true;
          this.setArenaWalls(a, true);
          audio.playSong(SONGS.boss);
          audio.play('roar');
          this.camera.shake(3, 0.4);
        }
      }
    }
    audio.setIntensity(this.musicIntensity());
    if (this.timer !== null) {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.state = 'midnight';
        this.stateT = 0;
        audio.play('die');
        return;
      }
      if (this.timer < 10 && Math.floor(this.timer) !== Math.floor(this.timer + dt)) {
        audio.play('tick');
        captions.show('THE CLOCK TICKS');
      }
    }
    // finale: portal breathes out bats
    const portal = this.world.find<Portal>('portal');
    if (portal && portal.closing <= 0) {
      this.portalSpawn -= dt;
      if (this.portalSpawn <= 0 && this.world.all<Bat>('enemy').length < 4) {
        this.portalSpawn = 4;
        this.world.add(new Bat(portal.x + 8, portal.y + 16));
      }
    }
    // night 5: drain the arena once the sluice is broken
    const sluice = this.world.find<Sluice>('sluice');
    // (and again if the Gill creature floods it once more, #76)
    if (sluice?.broken && (this.drainT < 0 || (this.drainT >= 4 && this.world.waterLevel !== null))) this.drainT = 0;
    if (this.drainT >= 0 && this.drainT < 4) {
      this.drainT += dt;
      const rowsDrained = Math.floor(this.drainT);
      const top = this.map.height - 5; // water rows start here
      for (let r = 0; r < rowsDrained && r < 3; r++) for (let tx = 0; tx < this.map.width; tx++) if (this.map.kindAt(tx, top + r) === 'water') this.map.setTile(tx, top + r, 0);
      this.world.waterLevel = rowsDrained >= 3 ? null : (top + rowsDrained) * TILE;
    }
    this.world.update(dt);
    // during a fight nobody leaves the arena, not even over the top of a wall Pip has climbed (#74)
    for (const ar of this.arenas)
      if (ar.started && !ar.cleared)
        for (const p of [this.player, this.player2]) {
          if (!p) continue;
          const b = p.body;
          const lo = ar.x + TILE;
          const hi = ar.x + ar.w - TILE - b.w;
          if (b.x < lo || b.x > hi) {
            b.x = Math.max(lo, Math.min(hi, b.x));
            b.vx = 0;
          }
        }
    const f = this.focus();
    this.camera.update(f.x, f.y, f.facing, dt, f.look);
    this.updateStray(dt);
    this.showHint(this.hints?.tick(dt, this.player.centerX, this.player.centerY, this.squad.active) ?? null);
    if (this.bubble && (this.bubble.t -= dt) <= 0) this.bubble = null;
    if (this.theme === 'graveyard' || this.theme === 'drain') {
      const s = this.storm.update(dt);
      if (s.thunder) audio.play('thunder');
      if (s.strike) this.world.lightning = LIT_TIME;
    }
    if (this.world.lightning > 0) this.world.lightning -= dt;
    this.crumbles.update(this.map, this.player.body, dt, (tx, ty) => {
      audio.play('break');
      this.world.particles.burst(tx * TILE + 8, ty * TILE + 4, 'grey', 6, 60);
    });
  }

  /** Attract-mode autopilot (#44): walk right, hop over things, shoot now and then. */
  private drive(dt: number): void {
    const s = this.demoSrc!;
    this.demoT += dt;
    s.clear();
    if (this.state !== 'play') {
      if (this.state === 'intro') s.add('menu');
      return;
    }
    const p = this.player;
    const map = this.map;
    s.add('right');
    const aheadX = p.x + p.w + 6;
    const wall = map.rectSolid(aheadX, p.y + 2, 4, p.h - 4) || this.world.all('crate').some((c) => c.x > p.x && c.x < p.x + 24);
    const gap = !map.rectSolid(aheadX, p.y + p.h + 2, 4, 8) && !map.rectHas(aheadX, p.y + p.h, 4, 8, 'oneway');
    const enemyNear = this.world.all('enemy').some((e) => Math.abs(e.x - p.x) < 60 && e.x > p.x);
    if ((wall || gap) && p.onGround) s.add('jump');
    if (enemyNear && Math.floor(this.demoT * 4) % 2 === 0) s.add('action');
    if (Math.floor(this.demoT) % 7 === 0 && this.demoT % 1 < dt * 2) s.add('swap');
    if (this.demoT > 40) {
      this.game.pop();
    }
  }

  draw(r: Renderer, alpha: number): void {
    const cam = this.camera.offset(alpha);
    const stormy = this.theme === 'graveyard' || this.theme === 'drain';
    const rise = Math.max(0, this.map.pixelHeight - SCREEN_H - cam.y);
    drawBackdrop(r, this.theme, cam.x, this.world.time, stormy ? this.storm.state(this.game.save.data.options.reducedFlash) : 'none', rise);
    // tiles
    const frame = Math.floor(this.world.time * 3);
    const kindAt = (x: number, y: number) => this.map.kindAt(x, y);
    const tx0 = Math.max(0, Math.floor(cam.x / TILE));
    const ty0 = Math.max(0, Math.floor(cam.y / TILE));
    const tx1 = Math.min(this.map.width - 1, tx0 + SCREEN_W / TILE + 1);
    const ty1 = Math.min(this.map.height - 1, ty0 + SCREEN_H / TILE + 1);
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const gid = this.map.gidAt(tx, ty);
        if (!gid) continue;
        const mask = gid <= 8 || gid === 14 ? maskAt(kindAt, tx, ty, this.map.height) : 0;
        // phantom platforms only show in a lightning flash; a faint dotted edge otherwise (#71)
        if (gid === PHANTOM_GID && this.world.lightning <= 0) {
          for (let x = 1; x < TILE; x += 3) r.rect(tx * TILE + x - cam.x, ty * TILE - cam.y, 1, 1, 'indigo');
          continue;
        }
        // a crumbling floor shakes before it goes
        const shake = gid === CRUMBLE_GID && this.crumbles.shaking(this.map, tx, ty) ? (Math.floor(this.world.time * 30) % 2) * 2 - 1 : 0;
        const t = tileSprite(gid, this.theme, frame, mask, Math.floor(hash2(tx, ty) * 4));
        if (t) r.sprite(t.sprite, t.pal, tx * TILE - cam.x + shake, ty * TILE - cam.y);
      }
    }
    // props stand on the floor behind everyone (#55)
    for (const pp of this.props) {
      const x = pp.x - cam.x;
      if (x > -32 && x < SCREEN_W) r.sprite(pp.prop.sprite, pp.prop.pal, x, pp.y - cam.y);
    }
    // entities by layer
    const ents = [...this.world.entities].sort((a, b) => (a.layer ?? 0) - (b.layer ?? 0));
    for (const e of ents) if (!e.dead || e === (this.player as Entity)) e.draw(r, cam.x, cam.y, alpha);
    this.particles.draw(r, cam.x, cam.y);
    drawForeground(r, this.theme, cam.x, this.world.time, rise);
    if (this.heatmap) this.drawHeatmap(r, cam.x, cam.y);
    // hit / swap flash
    if (this.world.flash > 0) r.dither(0, 0, SCREEN_W, SCREEN_H, this.world.flashColour, this.world.flash & 1);
    drawHud(r, { squad: this.squad, lives: this.game.save.data.options.assist.infiniteLives || this.opts.mode === 'rush' ? null : this.lives, timer: this.timer, pagePopup: this.pagePopup, popupT: this.popupT, popupTitle: this.popupTitle, prompts: this.game.prompts, p2: this.player2?.kidId ?? null, elapsed: this.opts.mode === 'timeAttack' || this.opts.mode === 'rush' ? this.elapsed : null });
    this.drawStray(r, cam);
    if (this.boss) this.boss.drawHud(r);
    if (this.bubble) this.drawHint(r, cam);
    if (this.picker !== null) this.drawPicker(r);
    const cx = SCREEN_W / 2;
    if (this.opts.demo) write(r, 'label', 'DEMO - PRESS ANY KEY', cx, SAFE.y + SAFE.h - 8, { align: 'center', colour: Math.floor(this.world.time * 2) % 2 ? 'text' : 'textDim' });
    switch (this.state) {
      case 'intro': {
        const inner = panel(r, { x: SAFE.x, y: 88, w: SAFE.w, h: 56 });
        const [head, place] = this.night ? this.night.title.split(': ') : ['MIDNIGHT', 'CLOSE THE PORTAL'];
        write(r, 'heading', head, cx, inner.y, { align: 'center' });
        write(r, 'body', place, cx, inner.y + 14, { align: 'center' });
        write(r, 'bodySoft', this.night ? `KIDS NEEDED: ${this.night.requiredKids.length}+` : 'EVERY KID. EVERY SEAL. 90 SECONDS.', cx, inner.y + 28, { align: 'center' });
        break;
      }
      case 'cleared': {
        const inner = panel(r, { x: 24, y: 96, w: SCREEN_W - 48, h: 32 });
        write(r, 'heading', this.night ? 'NIGHT CLEARED!' : 'THE PORTAL IS CLOSED!', cx, inner.y + 4, { align: 'center' });
        break;
      }
      case 'midnight': {
        const inner = panel(r, { x: 24, y: 92, w: SCREEN_W - 48, h: 40 });
        write(r, 'alert', 'MIDNIGHT!', cx, inner.y, { align: 'center' });
        write(r, 'body', 'THE PORTAL OPENS.', cx, inner.y + 14, { align: 'center' });
        break;
      }
      case 'dying':
        if (this.stateT > 0.8) write(r, 'alert', this.lives > 0 ? 'OUCH!' : 'THE SQUAD IS DOWN', cx, 108, { align: 'center' });
        break;
    }
  }

  /** How hard the music pushes right now (#81). */
  musicIntensity(): number {
    const next = this.arenas.find((a) => !a.started && a.boss !== 'none');
    const players = this.player2 ? [this.player, this.player2] : [this.player];
    const toArena = next ? Math.min(...players.map((p) => Math.max(0, next.x - p.centerX))) : null;
    return musicIntensity({ bossPhase: this.boss && this.boss.defeatTime < 0 ? this.boss.machine.phaseIndex : null, timer: this.timer, toArena, hp: this.squad.hp, maxHp: this.squad.maxHp });
  }

  private ended = false;
  /** The clock for a timed run (#82): the rush carries its time from stage to stage. */
  get elapsed(): number {
    return (this.opts.rush?.time ?? 0) + this.runTime;
  }

  /**
   * A post-game run is over (#82): record it if it was won, then go on: the
   * rush to its next boss, everything else back to the post-game menu.
   */
  private endRun(won: boolean): void {
    if (this.ended) return;
    this.ended = true;
    const save = this.game.save;
    const rec = save.data.records;
    const done = this.opts.onDone ?? (() => this.quitToHub());
    const mode = this.opts.mode!;
    let record = false;
    if (won && this.night) {
      if (this.opts.mode === 'rush') {
        const stage = (this.opts.rush?.stage ?? 0) + 1;
        if (stage < NIGHTS.length) {
          this.game.replace(new NightScene(this.game, NIGHTS[stage], { ...this.opts, rush: { stage, hp: this.squad.hp, time: this.elapsed } }));
          return;
        }
        if (rec.bossRush === null || this.elapsed < rec.bossRush) {
          rec.bossRush = this.elapsed;
          record = true;
        }
      } else if (this.opts.mode === 'timeAttack') record = bestTime(rec.timeAttack, this.night.id, this.runTime);
      else if (this.opts.mode === 'midnight') record = bestTime(rec.midnight, this.night.id, this.runTime);
    }
    save.data.silver = Math.max(save.data.silver, this.squad.silver);
    save.save();
    done({ mode, night: this.night?.id ?? null, won, record, time: mode === 'rush' ? this.elapsed : this.runTime });
  }

  /** What the camera follows (#77). */
  focus(): { x: number; y: number; facing: number; look: Look } {
    return coopFocus(this.player, this.player2);
  }

  private updateStray(dt: number): void {
    const pulled = this.tether.update(this.player, this.player2, this.camera, dt);
    if (pulled) {
      audio.play('swap');
      this.world.particles.burst(pulled.centerX, pulled.centerY, 'white', 8, 60);
    }
  }

  /** The off-screen arrow: at the edge nearest the player left behind, in their colour. */
  private drawStray(r: Renderer, cam: { x: number; y: number }): void {
    const s = this.tether.stray;
    if (!s) return;
    const sx = Math.max(10, Math.min(SCREEN_W - 10, s.centerX - cam.x));
    const sy = Math.max(HUD_H + 10, Math.min(SCREEN_H - 12, s.centerY - cam.y));
    const colour = s === this.player2 ? 'good' : 'accent';
    const dx = s.centerX - cam.x < 0 ? -1 : s.centerX - cam.x > SCREEN_W ? 1 : 0;
    const dy = dx ? 0 : s.centerY - cam.y < 0 ? -1 : 1;
    r.rect(sx - 4, sy - 4, 9, 9, 'panel');
    // a small triangle pointing at them
    for (let i = 0; i < 4; i++) {
      if (dx) r.rect(sx + (dx > 0 ? i - 2 : 1 - i), sy - 3 + i, 1, 7 - i * 2, colour);
      else r.rect(sx - 3 + i, sy + (dy > 0 ? i - 2 : 1 - i), 7 - i * 2, 1, colour);
    }
  }

  /** How this run went (#75). Pages and cards count everything found in this night so far. */
  result(): RunResult {
    const save = this.game.save.data;
    const pages = this.map.objectsOfType('page').map((o) => String(o.props.page ?? this.night?.page ?? ''));
    const cards = this.night ? nightCards(this.night.number) : [];
    return {
      time: this.runTime,
      deaths: this.deathsThisRun,
      pages: { found: pages.filter((p) => save.pages.includes(p)).length, total: pages.length },
      cards: { found: cards.filter((c) => save.cards.includes(c)).length, total: cards.length },
      silver: this.squad.silver,
      assist: assistActive(save.options.assist),
    };
  }

  /** Death heatmap overlay (#48), toggled with F3. */
  private drawHeatmap(r: Renderer, cx: number, cy: number): void {
    const deaths = this.game.save.data.deaths.filter((d) => d.night === this.id);
    const cells = new Map<string, number>();
    for (const d of deaths) {
      const k = `${Math.floor(d.x / TILE)},${Math.floor(d.y / TILE)}`;
      cells.set(k, (cells.get(k) ?? 0) + 1);
    }
    const max = Math.max(1, ...cells.values());
    for (const [k, n] of cells) {
      const [tx, ty] = k.split(',').map(Number);
      r.ctx.globalAlpha = 0.3 + 0.6 * (n / max);
      r.rect(tx * TILE - cx, ty * TILE - cy, TILE, TILE, n / max > 0.6 ? 'danger' : 'tan');
    }
    r.ctx.globalAlpha = 1;
    r.text(`DEATHS: ${deaths.length}`, 4, 20, 'danger');
  }

  /** Put a hint up for six seconds, unless hints are off or this is the attract-mode demo. */
  private showHint(h: Hint | null): void {
    if (h && !this.opts.demo && this.game.save.data.options.assist.hints) this.bubble = { hint: h, t: HINT_TIME };
  }

  /** A speech bubble above the active kid (below, near the top), kept inside the safe area. */
  private drawHint(r: Renderer, cam: { x: number; y: number }): void {
    const h = this.bubble!.hint;
    const w = 176;
    const lines = wrapTo('body', h.text, w - 12);
    const promptH = h.prompt ? 13 : 0;
    const bh = 7 + promptH + lines.length * 10 + 3;
    const px = Math.round(this.player.centerX - cam.x);
    const top = Math.round(this.player.body.y - cam.y);
    const x = Math.max(SAFE.x, Math.min(SAFE.x + SAFE.w - w, px - w / 2));
    let y = top - bh - 6;
    const below = y < HUD_H + 4;
    if (below) y = Math.min(SAFE.y + SAFE.h - bh, top + this.player.body.h + 6);
    r.box(x, y, w, bh, 'panel');
    // the tail points at the kid
    const tx = Math.max(x + 6, Math.min(x + w - 9, px - 1));
    for (let i = 0; i < 3; i++) {
      const ty = below ? y - 1 - i : y + bh + i;
      r.rect(tx + i, ty, 3 - i, 1, 'border');
    }
    let ly = y + 6;
    if (h.prompt) {
      prompt(r, this.game.prompts, h.prompt.action, h.prompt.label, x + 6, ly + 1, { style: 'body' });
      ly += promptH;
    }
    lines.forEach((l, i) => write(r, 'bodySoft', l, x + 6, ly + i * 10));
  }

  /** Swap picker: left/right choose, releasing swap picks; START closes it unchanged. */
  private updatePicker(): void {
    const input = this.game.input;
    const kids = KID_ORDER.filter((k) => this.squad.unlocked.includes(k));
    const at = kids.indexOf(KID_ORDER[this.picker!]);
    const dx = (input.pressed('right') ? 1 : 0) - (input.pressed('left') ? 1 : 0);
    if (dx) {
      this.picker = KID_ORDER.indexOf(kids[(at + dx + kids.length) % kids.length]);
      audio.play('menu');
    }
    if (input.pressed('pause')) {
      this.picker = null;
      this.swapHeld = 0;
      return;
    }
    if (!input.isDown('swap')) {
      const id = KID_ORDER[this.picker!];
      this.picker = null;
      this.swapHeld = 0;
      if (id !== this.squad.active && !this.player.swapToKid(this.world, id)) audio.play('tick');
    }
  }

  private drawPicker(r: Renderer): void {
    const cell = 44;
    const box = { x: (SCREEN_W - cell * 4 - 16) / 2, y: 80, w: cell * 4 + 16, h: 68 };
    const inner = panel(r, box);
    write(r, 'heading', 'PICK A KID', SCREEN_W / 2, inner.y, { align: 'center' });
    KID_ORDER.forEach((id, i) => {
      const x = inner.x + i * cell + (cell - 28) / 2;
      const y = inner.y + 14;
      const unlocked = this.squad.unlocked.includes(id);
      const fits = unlocked && id !== this.player2?.kidId && this.player.fits(this.world, KIDS[id]);
      const sel = i === this.picker;
      r.rect(x, y, 28, 26, 'panel');
      r.box(x, y, 28, 26, 'panel', sel ? 'accent' : 'shade', sel ? 'accentShade' : 'edge');
      const s = KID_PORTRAITS[id];
      r.spriteScaled(s, !unlocked ? SILHOUETTE_PAL : fits ? KIDS[id].palette : PORTRAIT_DIM_PAL, x + 14 - s.w, y + 25 - s.h * 2, 2);
      write(r, 'body', KIDS[id].name, x + 14, y + 29, { align: 'center', colour: sel ? 'text' : fits ? 'textSoft' : 'textFaint' });
    });
  }

  /** The finale's countdown (#28), as long as the assist option says, or none (#78). */
  private finaleSeconds(): number | null {
    if (!this.map.props.timer) return null;
    const t = this.game.save.data.options.assist.finaleTimer;
    return t > 0 ? t : null;
  }

  /** Exposed for the smoke test. */
  get debug() {
    return { world: this.world, player: this.player, state: this.state, boss: this.boss, map: this.map, lives: this.lives };
  }
  get exitObj(): Exit | undefined {
    return this.world.find<Exit>('exit');
  }
  get seals(): Seal[] {
    return this.world.all<Seal>('seal');
  }
}
