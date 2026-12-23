/** Plays story chapters (#57): framed panel art, typewriter text, A to advance, START to skip. */
import type { Renderer } from '../../engine/render';
import { audio } from '../../engine/audio';
import type { Game, Scene } from './scene';
import { BOX, type Chapter } from '../story';
import { SONGS } from '../music';
import { wrap, write } from '../design/type';
import { SAFE } from '../design/layout';
import { prompt } from '../ui/prompt';

export const TEXT_COLS = 26;
const CPS = 32;

export class StoryScene implements Scene {
  private panels: { chapter: string; text: string; art: Chapter['panels'][number]['art']; sound?: string }[];
  private index = 0;
  private sounded = -1;
  private shown = 0;
  private t = 0;
  private lastBlip = 0;
  private finished = false;

  constructor(private game: Game, chapters: Chapter[], private onDone: () => void) {
    this.panels = chapters.flatMap((c) => c.panels.map((p) => ({ chapter: c.id, ...p })));
  }

  enter(): void {
    audio.playSong(SONGS.hub);
    if (!this.panels.length) this.finish();
  }

  private get current() {
    return this.panels[Math.min(this.index, this.panels.length - 1)];
  }

  private finish(): void {
    if (this.finished) return;
    this.finished = true;
    const seen = this.game.save.data.storySeen;
    for (const p of this.panels) if (!seen.includes(p.chapter)) seen.push(p.chapter);
    this.game.save.save();
    this.onDone();
  }

  update(dt: number): void {
    if (this.finished || !this.panels.length) return;
    if (this.sounded !== this.index) {
      this.sounded = this.index;
      if (this.current.sound) audio.play(this.current.sound);
    }
    this.t += dt;
    const input = this.game.input;
    const full = this.current.text.length;
    if (this.shown < full) {
      this.shown = Math.min(full, this.shown + dt * CPS);
      if (Math.floor(this.shown) - this.lastBlip >= 3) {
        this.lastBlip = Math.floor(this.shown);
        audio.play('tick');
      }
    }
    if (input.pressed('pause')) {
      audio.play('confirm');
      this.finish();
      return;
    }
    if (input.pressed('jump') || input.pressed('action')) {
      if (this.shown < full) this.shown = full;
      else {
        audio.play('menu');
        this.index++;
        this.shown = 0;
        this.lastBlip = 0;
        this.t = 0;
        if (this.index >= this.panels.length) this.finish();
      }
    }
  }

  draw(r: Renderer): void {
    r.clear('screen');
    if (!this.panels.length) return;
    const p = this.current;
    // the picture, clipped to its frame
    r.ctx.save();
    r.ctx.beginPath();
    r.ctx.rect(BOX.x, BOX.y, BOX.w, BOX.h);
    r.ctx.clip();
    p.art(r, this.t);
    r.ctx.restore();
    // frame: a light border inset from a dark one, like the dialog boxes
    r.rect(BOX.x - 3, BOX.y - 3, BOX.w + 6, 2, 'lightGrey');
    r.rect(BOX.x - 3, BOX.y + BOX.h + 1, BOX.w + 6, 2, 'shade');
    r.rect(BOX.x - 3, BOX.y - 1, 2, BOX.h + 2, 'lightGrey');
    r.rect(BOX.x + BOX.w + 1, BOX.y - 1, 2, BOX.h + 2, 'shade');
    // typewriter text
    r.box(BOX.x - 3, 140, BOX.w + 6, 78, 'panel');
    const lines = wrap(p.text, TEXT_COLS);
    let left = Math.floor(this.shown);
    lines.forEach((line, i) => {
      const visible = line.slice(0, Math.max(0, left));
      left -= line.length + 1;
      write(r, 'body', visible, BOX.x + 6, 150 + i * 13);
    });
    if (this.shown >= p.text.length && Math.floor(this.t * 3) % 2 === 0) r.text('▼', BOX.x + BOX.w - 12, 206, 'accent');
    // footer on the last safe line: page count and how to skip
    const footY = SAFE.y + SAFE.h - 8;
    write(r, 'caption', `${this.index + 1}/${this.panels.length}`, BOX.x - 3, footY);
    prompt(r, this.game.prompts, 'pause', 'SKIP', BOX.x + BOX.w + 3, footY, { align: 'right', style: 'caption' });
  }
}
