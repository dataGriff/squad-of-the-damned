/**
 * App icons (#83), drawn from the game's own sprites: the four squad
 * portraits in HUD frames on a night sky, 32×32 and scaled up with nearest
 * neighbour. Writes the web app icons to public/icons/ and the 1024px source
 * the desktop icons are generated from (npx tauri icon, see README).
 *
 *   npm run icons
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { KID_PORTRAITS } from '../src/game/art/kids';
import { KIDS, KID_ORDER } from '../src/game/squad';
import { MASTER_PALETTE, hexToRgb, type PaletteName, type SpritePalette } from '../src/game/palette';
import type { Sprite } from '../src/engine/sprites';
import { encodePng } from './lib/png';

const N = 32;
const px = new Uint8Array(N * N * 4);
const put = (x: number, y: number, c: PaletteName | string) => {
  if (x < 0 || y < 0 || x >= N || y >= N) return;
  const [r, g, b] = hexToRgb(c.startsWith('#') ? c : MASTER_PALETTE[c as PaletteName]);
  px.set([r, g, b, 255], (y * N + x) * 4);
};
const rect = (x: number, y: number, w: number, h: number, c: PaletteName) => {
  for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) put(i, j, c);
};
const blit = (s: Sprite, p: SpritePalette, x0: number, y0: number) => {
  for (let y = 0; y < s.h; y++) for (let x = 0; x < s.w; x++) {
    const v = s.px[y * s.w + x];
    if (v) put(x0 + x, y0 + y, p[v] as string);
  }
};

// night sky: navy fading to indigo at the bottom, with a few stars
rect(0, 0, N, N, 'navy');
for (let y = 20; y < N; y++) for (let x = 0; x < N; x++) if ((x + y) % 2 === 0 || y > 26) put(x, y, 'indigo');
for (const [x, y] of [[15, 6], [15, 24], [31, 10], [0, 22]]) put(x, y, 'moon');

// the squad: four portraits in bevelled frames, Casey's in gold like the active kid on the HUD
KID_ORDER.forEach((id, i) => {
  const fx = 1 + (i % 2) * 16;
  const fy = 1 + Math.floor(i / 2) * 16;
  rect(fx, fy, 14, 14, 'black');
  const [light, dark]: [PaletteName, PaletteName] = i === 0 ? ['yellow', 'rust'] : ['grey', 'darkGrey'];
  rect(fx, fy, 14, 1, light);
  rect(fx, fy, 1, 14, light);
  rect(fx, fy + 13, 14, 1, dark);
  rect(fx + 13, fy, 1, 14, dark);
  const s = KID_PORTRAITS[id];
  blit(s, KIDS[id].palette, fx + 7 - Math.floor(s.w / 2), fy + 13 - s.h);
});

/** The 32px art scaled by an integer factor, centred on a navy square of `size` (padding for maskable icons). */
function scaled(size: number, scale: number): Uint8Array {
  const out = new Uint8Array(size * size * 4);
  const [r, g, b] = hexToRgb(MASTER_PALETTE.navy);
  for (let i = 0; i < size * size; i++) out.set([r, g, b, 255], i * 4);
  const off = Math.floor((size - N * scale) / 2);
  for (let y = 0; y < N * scale; y++) for (let x = 0; x < N * scale; x++) {
    const s = (Math.floor(y / scale) * N + Math.floor(x / scale)) * 4;
    out.set(px.subarray(s, s + 4), ((off + y) * size + off + x) * 4);
  }
  return out;
}

mkdirSync('public/icons', { recursive: true });
const write = (file: string, size: number, scale: number) => writeFileSync(file, encodePng(size, size, scaled(size, scale)));
write('public/icons/icon-32.png', 32, 1);
write('public/icons/icon-192.png', 192, 6);
write('public/icons/icon-512.png', 512, 16);
// maskable: the art inside the central 80% safe zone
write('public/icons/maskable-512.png', 512, 12);
write('public/icons/apple-touch-icon.png', 180, 5);
write('src-tauri/icons/source-1024.png', 1024, 32);
console.log('Icons written to public/icons/ and src-tauri/icons/source-1024.png');
