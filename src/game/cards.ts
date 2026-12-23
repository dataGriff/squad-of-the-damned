/**
 * Monster trading cards (#75): three hidden in each night, off the main path.
 * The squad collects them; some sit behind upgrade gates (#74), so a night
 * can't be completed the first time through.
 */
import type { Renderer } from '../engine/render';
import { audio } from '../engine/audio';
import { defineSprite } from '../engine/sprites';
import { rand } from '../engine/random';
import { pal } from './palette';
import type { Entity, World } from './world';

export interface CardDef {
  /** The night it's hidden in (1-6). */
  night: number;
  /** Its number in the set, 1-18. */
  no: number;
  name: string;
  /** The upgrade needed to reach it, if any. */
  needs?: string;
}

export const CARDS: Record<string, CardDef> = {
  'card-count': { night: 1, no: 1, name: 'THE COUNT' },
  'card-armour': { night: 1, no: 2, name: 'HAUNTED ARMOUR' },
  'card-bat': { night: 1, no: 3, name: 'VAMPIRE BAT', needs: 'pound' },
  'card-giant': { night: 2, no: 4, name: 'THE GIANT' },
  'card-ghost': { night: 2, no: 5, name: 'GHOST' },
  'card-hand': { night: 2, no: 6, name: 'GRAVE HAND', needs: 'cling' },
  'card-wolfman': { night: 3, no: 7, name: 'THE WOLFMAN' },
  'card-crow': { night: 3, no: 8, name: 'CROW' },
  'card-rat': { night: 3, no: 9, name: 'RAT' },
  'card-mummy': { night: 4, no: 10, name: 'THE MUMMY' },
  'card-mumrat': { night: 4, no: 11, name: 'MUMMIFIED RAT' },
  'card-frog': { night: 4, no: 12, name: 'FROG' },
  'card-gill': { night: 5, no: 13, name: 'THE GILL CREATURE' },
  'card-eel': { night: 5, no: 14, name: 'EEL' },
  'card-squad': { night: 5, no: 15, name: 'THE SQUAD (SHINY!)' },
  'card-invisible': { night: 6, no: 16, name: 'THE INVISIBLE MAN' },
  'card-guest': { night: 6, no: 17, name: 'INVISIBLE GUEST' },
  'card-suitcase': { night: 6, no: 18, name: 'SNAPPING SUITCASE', needs: 'cling' },
};

/** Card ids hidden in a night. */
export function nightCards(night: number): string[] {
  return Object.keys(CARDS).filter((id) => CARDS[id].night === night);
}

export const CARD = defineSprite('card', [
  '................',
  '...1111111111...',
  '...1222222221...',
  '...1233333321...',
  '...1231331321...',
  '...1233333321...',
  '...1233113321...',
  '...1231111321...',
  '...1233333321...',
  '...1222222221...',
  '...1211112121...',
  '...1222222221...',
  '...1211212121...',
  '...1222222221...',
  '...1111111111...',
  '................',
]);
export const CARD_PAL = pal('black', 'white', 'red');

export const CARD_ART = [{ id: 'card', sprites: [CARD], pal: CARD_PAL }];

/** A card on the map: it bobs, and the first kid to touch it takes it. */
export class Card implements Entity {
  kind = 'card';
  dead = false;
  w = 12;
  h = 14;
  private t = 0;
  constructor(
    public x: number,
    public y: number,
    public id: string,
  ) {
    this.x += 2;
    this.y += 1;
  }
  update(world: World, dt: number): void {
    this.t += dt;
    if (world.playerIn(this)) {
      this.dead = true;
      audio.play('keepsake');
      for (let i = 0; i < 10; i++) world.particles.sparkle(this.x + rand() * 12, this.y + rand() * 14, 'white');
      world.events.onCard?.(this.id);
    }
  }
  draw(r: Renderer, cx: number, cy: number): void {
    // it turns: a flash of the card's edge every couple of seconds
    const turn = this.t % 2.4 < 0.15;
    const bob = Math.round(Math.sin(this.t * 3) * 1.5);
    if (turn) r.rect(Math.round(this.x + 5 - cx), Math.round(this.y - 1 + bob - cy), 2, 14, 'white');
    else r.sprite(CARD, CARD_PAL, this.x - 2 - cx, this.y - 1 + bob - cy);
  }
}
