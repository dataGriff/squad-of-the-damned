/**
 * After midnight (#82): the treehouse menu that opens once the portal is
 * closed. Boss rush, time attack and midnight mode, with their best times,
 * and the extras (sound test, art gallery) once every page is found.
 */
import type { Renderer } from '../../engine/render';
import { SCREEN_W } from '../../engine/constants';
import { audio, maxIntensity, SFX, STINGERS } from '../../engine/audio';
import type { Game, Scene } from './scene';
import { SONGS } from '../music';
import { NIGHTS } from '../levels/nights';
import { drawBackdrop } from '../backdrop';
import { write } from '../design/type';
import { SAFE } from '../design/layout';
import { Menu } from '../ui/menu';
import { panel } from '../ui/panel';
import { prompt } from '../ui/prompt';
import { runClock } from '../hud';
import { artRegistry, type ArtEntry } from '../art/registry';
import { NightScene } from './night';
import { HubScene } from './ui';
import { extrasUnlocked, type PostMode, type RunEnd } from '../postgame';

const SAFE_RIGHT = SAFE.x + SAFE.w;
const FOOTER_Y = SAFE.y + SAFE.h - 8;
const MODE_NAME: Record<PostMode, string> = { rush: 'BOSS RUSH', timeAttack: 'TIME ATTACK', midnight: 'MIDNIGHT MODE' };
const BLURB: Record<PostMode, string> = {
  rush: 'EVERY BOSS, ONE POOL.',
  timeAttack: 'ANY NIGHT VS THE CLOCK.',
  midnight: 'ONE HEART EACH, NO LAMPS',
};

/** Start a post-game run that comes back here when it ends. */
export function startRun(game: Game, mode: PostMode, night = 0): void {
  const back = (end: RunEnd) => game.replace(new PostGameScene(game, end));
  if (mode === 'rush') game.replace(new NightScene(game, NIGHTS[0], { mode, rush: { stage: 0, hp: 99, time: 0 }, onDone: back }));
  else game.replace(new NightScene(game, NIGHTS[night], { mode, onDone: back }));
}

export class PostGameScene implements Scene {
  private menu: Menu;
  private nights: Menu;
  private extras: Menu;
  private view: 'main' | 'nights' | 'extras' = 'main';
  private pick: PostMode = 'timeAttack';
  private t = 0;

  constructor(private game: Game, private last: RunEnd | null = null) {
    this.menu = new Menu([], (i) => this.choose(i), () => this.leave());
    this.nights = new Menu([], (i) => (i < NIGHTS.length ? startRun(game, this.pick, i) : (this.view = 'main')), () => (this.view = 'main'));
    this.extras = new Menu(['SOUND TEST', 'ART GALLERY', 'BACK'], (i) => {
      if (i === 0) game.push(new SoundTestScene(game));
      else if (i === 1) game.push(new GalleryScene(game));
      else this.view = 'main';
    }, () => (this.view = 'main'));
    this.refresh();
  }

  private get records() {
    return this.game.save.data.records;
  }

  private refresh(): void {
    const rec = this.records;
    const extras = extrasUnlocked(this.game.save.data);
    this.menu.setItems([
      { label: 'BOSS RUSH', value: rec.bossRush === null ? '--' : runClock(rec.bossRush) },
      { label: 'TIME ATTACK', value: `${Object.keys(rec.timeAttack).length}/${NIGHTS.length}` },
      { label: 'MIDNIGHT MODE', value: `${Object.keys(rec.midnight).length}/${NIGHTS.length}` },
      extras ? { label: 'EXTRAS' } : { label: 'EXTRAS (FIND EVERY PAGE)', disabled: true },
      { label: 'BACK' },
    ]);
  }

  private choose(i: number): void {
    if (i === 0) startRun(this.game, 'rush');
    else if (i === 1 || i === 2) {
      this.pick = i === 1 ? 'timeAttack' : 'midnight';
      const table = this.pick === 'timeAttack' ? this.records.timeAttack : this.records.midnight;
      this.nights.setItems([...NIGHTS.map((n) => ({ label: `${n.number} ${n.short}`, value: n.id in table ? runClock(table[n.id]) : '--' })), { label: 'BACK' }]);
      this.view = 'nights';
    } else if (i === 3) this.view = 'extras';
    else this.leave();
  }

  private leave(): void {
    this.game.replace(new HubScene(this.game));
  }

  enter(): void {
    audio.playSong(SONGS.hub);
    this.refresh();
  }

  update(dt: number): void {
    this.t += dt;
    const input = this.game.input;
    if (this.view === 'main') this.menu.update(input);
    else if (this.view === 'nights') this.nights.update(input);
    else this.extras.update(input);
  }

  draw(r: Renderer): void {
    drawBackdrop(r, 'graveyard', 0, this.t);
    r.box(0, 0, SCREEN_W, SAFE.y + 18, 'panel');
    write(r, 'heading', 'AFTER MIDNIGHT', SCREEN_W / 2, SAFE.y + 2, { align: 'center' });
    // how the last run went
    if (this.last) {
      const l = this.last;
      const head = l.won ? (l.record ? 'NEW RECORD!' : 'CLEARED') : l.mode === 'rush' ? 'THE RUSH IS OVER' : 'OUT OF LIVES';
      const inner = panel(r, { x: SAFE.x + 24, y: 40, w: SAFE.w - 48, h: 30 }, 'paper');
      write(r, 'paperHeading', head, SCREEN_W / 2, inner.y - 1, { align: 'center' });
      write(r, 'paperNote', l.won ? `${MODE_NAME[l.mode]}  ${runClock(l.time)}` : MODE_NAME[l.mode], SCREEN_W / 2, inner.y + 10, { align: 'center' });
    }
    const box = { x: SAFE.x, y: 84, w: SAFE.w, h: 132 };
    const inner = panel(r, box);
    if (this.view === 'main') {
      this.menu.draw(r, inner.x, inner.y, { valueX: inner.w - 64 });
      const mode = (['rush', 'timeAttack', 'midnight'] as const)[this.menu.index];
      if (mode) write(r, 'hint', BLURB[mode], inner.x, inner.y + inner.h - 8);
      else if (this.menu.index === 3) write(r, 'hint', 'SOUND TEST AND GALLERY.', inner.x, inner.y + inner.h - 8);
    } else if (this.view === 'nights') {
      write(r, 'label', `${MODE_NAME[this.pick]}  BEST`, inner.x + inner.w, inner.y - 1, { align: 'right' });
      this.nights.draw(r, inner.x, inner.y + 12, { valueX: inner.w - 48 });
    } else this.extras.draw(r, inner.x, inner.y, {});
    prompt(r, this.game.prompts, 'pause', 'BACK', SAFE_RIGHT, FOOTER_Y, { align: 'right' });
  }
}

/** Every song (at every layer), stinger and effect, through the tracker (#81, #82). */
/** The sound test and gallery fill the screen: the graveyard behind, a title bar, a panel. */
function screenFrame(r: Renderer, title: string, t: number): void {
  drawBackdrop(r, 'graveyard', 0, t);
  r.box(0, 0, SCREEN_W, SAFE.y + 18, 'panel');
  write(r, 'heading', title, SCREEN_W / 2, SAFE.y + 2, { align: 'center' });
}

export class SoundTestScene implements Scene {
  private t = 0;
  readonly songs = Object.keys(SONGS);
  readonly stingers = Object.keys(STINGERS);
  readonly sfx = Object.keys(SFX);
  /** Selected row (song, layer, stinger, effect, back) and the choice in each list. */
  row = 0;
  song = 0;
  layer = 0;
  stinger = 0;
  effect = 0;
  playing: string | null = null;
  constructor(private game: Game) {}

  private get rows(): [string, string][] {
    const s = SONGS[this.songs[this.song]];
    return [
      ['SONG', s.name.toUpperCase()],
      ['LAYER', `${this.layer}/${maxIntensity(s)}`],
      ['STINGER', this.stingers[this.stinger].toUpperCase()],
      ['EFFECT', this.sfx[this.effect].toUpperCase()],
      ['BACK', ''],
    ];
  }

  private step(dir: number): void {
    const wrap = (i: number, n: number) => (i + dir + n) % n;
    if (this.row === 0) {
      this.song = wrap(this.song, this.songs.length);
      this.layer = 0;
    } else if (this.row === 1) this.layer = wrap(this.layer, maxIntensity(SONGS[this.songs[this.song]]) + 1);
    else if (this.row === 2) this.stinger = wrap(this.stinger, this.stingers.length);
    else if (this.row === 3) this.effect = wrap(this.effect, this.sfx.length);
    // a song's layer changes live, on the beat
    if (this.row === 1 && this.playing === this.songs[this.song]) audio.setIntensity(this.layer);
  }

  /** Play whatever the selected row is. */
  play(): void {
    if (this.row === 0 || this.row === 1) {
      const name = this.songs[this.song];
      audio.playSong(SONGS[name]);
      audio.setIntensity(this.layer);
      this.playing = name;
    } else if (this.row === 2) audio.play(this.stingers[this.stinger]);
    else if (this.row === 3) audio.play(this.sfx[this.effect]);
  }

  private close(): void {
    audio.playSong(SONGS.hub);
    this.game.pop();
  }

  update(dt: number): void {
    this.t += dt;
    const input = this.game.input;
    if (input.pressed('down')) this.row = (this.row + 1) % 5;
    if (input.pressed('up')) this.row = (this.row + 4) % 5;
    if (input.pressed('left')) this.step(-1);
    if (input.pressed('right')) this.step(1);
    if (input.pressed('jump') || input.pressed('menu')) {
      if (this.row === 4) this.close();
      else this.play();
    }
    if (input.pressed('pause')) this.close();
  }

  draw(r: Renderer): void {
    screenFrame(r, 'SOUND TEST', this.t);
    const inner = panel(r, { x: SAFE.x, y: 56, w: SAFE.w, h: 136 });
    this.rows.forEach(([label, value], i) => {
      const y = inner.y + 4 + i * 16;
      const sel = i === this.row;
      write(r, 'body', `${sel ? '>' : ' '} ${label}`, inner.x, y, { colour: sel ? 'accent' : 'text' });
      if (value) write(r, 'body', `< ${value} >`, inner.x + inner.w, y, { align: 'right', colour: sel ? 'accent' : 'textSoft' });
    });
    write(r, 'hint', this.playing ? `NOW PLAYING ${this.playing.toUpperCase()}  LAYER ${audio.intensity}` : 'LEFT/RIGHT TO CHOOSE', inner.x, inner.y + inner.h - 8);
    prompt(r, this.game.prompts, 'jump', 'PLAY', SAFE_RIGHT, FOOTER_Y, { align: 'right' });
  }
}

/** Every registered sprite (#63), a page per entry, as the style guide draws them (#82). */
export class GalleryScene implements Scene {
  readonly entries: ArtEntry[] = artRegistry().filter((e) => e.sprites.length && !e.anySolid);
  index = 0;
  private t = 0;
  constructor(private game: Game) {}

  update(dt: number): void {
    this.t += dt;
    const input = this.game.input;
    const n = this.entries.length;
    if (input.pressed('right') || input.pressed('down')) {
      this.index = (this.index + 1) % n;
      audio.play('menu');
    }
    if (input.pressed('left') || input.pressed('up')) {
      this.index = (this.index - 1 + n) % n;
      audio.play('menu');
    }
    if (input.pressed('pause') || input.pressed('menu') || input.pressed('action')) this.game.pop();
  }

  draw(r: Renderer): void {
    const e = this.entries[this.index];
    screenFrame(r, 'ART GALLERY', this.t);
    const inner = panel(r, { x: SAFE.x, y: 40, w: SAFE.w, h: 168 });
    write(r, 'heading', e.id.toUpperCase().replace(':', ' '), inner.x, inner.y);
    write(r, 'label', `${this.index + 1}/${this.entries.length}`, inner.x + inner.w, inner.y, { align: 'right' });
    const pal = e.palettes[0];
    // the first sprite, animated through the entry's frames, large on the left
    const frame = e.sprites[Math.floor(this.t * 6) % e.sprites.length];
    const scale = Math.max(1, Math.min(4, Math.floor(Math.min(64 / frame.w, 96 / frame.h))));
    const ox = inner.x + 36 - (frame.w * scale) / 2;
    const oy = inner.y + 20;
    r.spriteScaled(frame, pal, ox, oy, scale);
    // every sprite in the entry, packed in rows on the right
    let x = inner.x + 80;
    let y = inner.y + 20;
    let rowH = 0;
    const right = inner.x + inner.w;
    for (const s of e.sprites) {
      if (x + s.w > right) {
        x = inner.x + 80;
        y += rowH + 4;
        rowH = 0;
      }
      if (y + s.h > inner.y + inner.h - 12) break;
      r.sprite(s, pal, x, y);
      x += s.w + 4;
      rowH = Math.max(rowH, s.h);
    }
    write(r, 'hint', `${e.category.toUpperCase()}  ${e.sprites.length} SPRITES  ${e.palettes.length} PALETTES`, inner.x, inner.y + inner.h - 8);
    prompt(r, this.game.prompts, 'pause', 'BACK', SAFE_RIGHT, FOOTER_Y, { align: 'right' });
  }
}
