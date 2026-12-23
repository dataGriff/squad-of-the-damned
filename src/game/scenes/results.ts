/**
 * The results screen after a night (#75): how the run went, its rank, and
 * whether that beat the night's best. Any confirm moves on.
 */
import type { Renderer } from '../../engine/render';
import { SCREEN_W } from '../../engine/constants';
import { audio } from '../../engine/audio';
import type { Game, Scene } from './scene';
import type { NightDef } from '../levels/nights';
import { clockTime, rankFor, type RunResult } from '../results';
import { write } from '../design/type';
import { SAFE } from '../design/layout';
import { panel } from '../ui/panel';
import { prompt } from '../ui/prompt';

export class ResultsScene implements Scene {
  private t = 0;
  readonly rank: string;
  readonly improved: boolean;
  constructor(
    private game: Game,
    private night: NightDef,
    readonly result: RunResult,
    readonly par: number,
    private next: () => void,
  ) {
    this.rank = rankFor(result, par);
    this.improved = game.save.recordResult(night.id, { rank: this.rank, time: Math.round(result.time), cards: result.cards.found });
  }
  update(dt: number): void {
    const was = this.t;
    this.t += dt;
    // the rank stamps down after the numbers
    if (was < 1.2 && this.t >= 1.2) audio.play(this.rank === 'S' || this.rank === 'A' ? 'page' : 'checkpoint');
    const i = this.game.input;
    if (this.t > 1.2 && (i.pressed('menu') || i.pressed('jump'))) {
      audio.play('confirm');
      this.next();
    }
  }
  draw(r: Renderer): void {
    r.clear('screen');
    const cx = SCREEN_W / 2;
    write(r, 'heading', `NIGHT ${this.night.number} CLEARED`, cx, SAFE.y + 8, { align: 'center' });
    write(r, 'bodySoft', this.night.short, cx, SAFE.y + 22, { align: 'center' });
    const res = this.result;
    const rows: [string, string][] = [
      ['TIME', clockTime(res.time)],
      ['PAR', clockTime(this.par)],
      ['DEATHS', String(res.deaths)],
      ['PAGES', `${res.pages.found}/${res.pages.total}`],
      ['CARDS', `${res.cards.found}/${res.cards.total}`],
      ['SILVER', String(res.silver)],
    ];
    const inner = panel(r, { x: SAFE.x + 8, y: 64, w: 128, h: rows.length * 13 + 12 });
    rows.forEach(([k, v], i) => {
      // each line appears in turn
      if (this.t < 0.15 * i) return;
      write(r, 'body', k, inner.x, inner.y + i * 13);
      write(r, 'display', v, inner.x + inner.w, inner.y + i * 13, { align: 'right' });
    });
    const rx = SAFE.x + SAFE.w - 48;
    write(r, 'heading', 'RANK', rx, 64, { align: 'center' });
    if (this.t >= 1.2) {
      write(r, 'title', this.rank, rx - 9, 82);
      if (this.improved) write(r, 'alert', 'NEW BEST!', rx, 118, { align: 'center' });
    }
    if (res.assist) write(r, 'bodySoft', 'ASSIST ON', rx, 134, { align: 'center' });
    if (this.t > 1.2) prompt(r, this.game.prompts, 'jump', 'CONTINUE', cx, SAFE.y + SAFE.h - 8, { align: 'center', style: 'bodySoft' });
  }
}
