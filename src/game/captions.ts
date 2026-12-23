/**
 * Sound captions (#78): short on-screen text for cues that are mainly heard.
 * Sounds that are already obvious on screen (jumps, hits, menu blips) are not
 * captioned. Captions show even when the sound is muted or audio is locked.
 */
import type { Renderer } from '../engine/render';
import { SAFE } from './design/layout';
import { measure, write } from './design/type';
import { HUD_H } from './hud';

/** Sound effect → caption. `tick` is left out: it is also the menu's "can't do that", so the clock captions itself. */
export const SFX_CAPTIONS: Record<string, string> = {
  thunder: 'THUNDER RUMBLES',
  howl: 'A HOWL ECHOES',
  roar: 'A ROAR',
  portal: 'THE PORTAL HUMS',
  gust: 'A GUST OF WIND',
  flutter: 'BATS SCATTER',
  latch: 'A LATCH CLANKS',
};

/** How long a caption stays up, in seconds. */
export const CAPTION_TIME = 2.5;
const MAX = 3;

export class Captions {
  private list: { text: string; t: number }[] = [];

  /** Show a caption, or refresh it if it is already up. */
  show(text: string): void {
    const hit = this.list.find((c) => c.text === text);
    if (hit) hit.t = CAPTION_TIME;
    else this.list.push({ text, t: CAPTION_TIME });
    if (this.list.length > MAX) this.list.shift();
  }

  /** Caption a sound effect by name, if it has one. */
  sound(name: string): void {
    const text = SFX_CAPTIONS[name];
    if (text) this.show(text);
  }

  update(dt: number): void {
    for (const c of this.list) c.t -= dt;
    this.list = this.list.filter((c) => c.t > 0);
  }

  get active(): readonly string[] {
    return this.list.map((c) => c.text);
  }

  clear(): void {
    this.list = [];
  }

  /** Bracketed, top-left under the HUD and the boss bar, on a black strip so they read over anything. */
  draw(r: Renderer): void {
    this.list.forEach((c, i) => {
      const text = `[${c.text}]`;
      const y = HUD_H + 14 + i * 11;
      r.rect(SAFE.x - 1, y - 2, measure('body', text) + 2, 11, 'panel');
      write(r, 'body', text, SAFE.x, y);
    });
  }
}

export const captions = new Captions();
