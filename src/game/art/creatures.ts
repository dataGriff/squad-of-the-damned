/** Hint art for every manual page: bosses and fodder (monsters.ts) and signature enemies (#73). */
import type { Sprite } from '../../engine/sprites';
import type { SpritePalette } from '../palette';
import { CREATURE_ART } from './monsters';
import { SIGNATURE_ART } from './signature';

export function creatureArt(key: string): { sprite: Sprite; pal: SpritePalette } {
  const art = CREATURE_ART[key] ?? SIGNATURE_ART[key as keyof typeof SIGNATURE_ART];
  if (!art) throw new Error(`No creature art for '${key}'`);
  return art;
}
