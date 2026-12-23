import { describe, expect, it } from 'vitest';
import { HintTracker, findGates, GATE_WAIT, SHRUGS, type Gate } from '../src/game/hints';
import { TileMap } from '../src/engine/tilemap';
import { LEVEL_JSON } from '../src/game/levels';
import { missingGlyphs } from '../src/game/design/type';

const VENT: Gate = { kind: 'vent', x: 500, y: 200 };

describe('contextual hints (#79)', () => {
  it('three deaths in one spot by a gate name the kid who gets past it', () => {
    const h = new HintTracker([VENT]);
    expect(h.death(480, 200, 'sling')).toBeNull();
    expect(h.death(470, 205, 'sling')).toBeNull();
    const hint = h.death(490, 198, 'sling');
    expect(hint?.prompt).toEqual({ action: 'swap', label: 'SWAP TO PIP' });
    expect(hint?.text).toContain('VENTS');
    // once per night
    expect(h.death(490, 198, 'sling')).toBeNull();
  });

  it('scattered deaths say nothing', () => {
    const h = new HintTracker([VENT]);
    for (const x of [100, 300, 700, 900]) expect(h.death(x, 200, 'sling')).toBeNull();
  });

  it('waiting at a gate with the wrong kid hints after 45 seconds, never with the right kid', () => {
    const h = new HintTracker([VENT]);
    let got = null;
    for (let t = 0; t < GATE_WAIT - 1; t++) got ??= h.tick(1, 510, 200, 'big');
    expect(got).toBeNull();
    expect(h.tick(1, 510, 200, 'big')?.id).toBe('gate:vent');
    const right = new HintTracker([VENT]);
    for (let t = 0; t < GATE_WAIT * 2; t++) expect(right.tick(1, 510, 200, 'little')).toBeNull();
  });

  it('hits sparking off a boss without its page explain why after five', () => {
    const h = new HintTracker([]);
    for (let i = 1; i < SHRUGS; i++) expect(h.shrug('vampire', 'THE COUNT', true, 0, 0)).toBeNull();
    expect(h.shrug('vampire', 'THE COUNT', true, 0, 0)?.text).toContain('MANUAL PAGE');
    // a hit that sparks off for another reason (no opening) is not counted
    const other = new HintTracker([]);
    for (let i = 0; i < SHRUGS * 2; i++) expect(other.shrug('vampire', 'THE COUNT', false, 0, 0)).toBeNull();
  });

  it('deaths at a boss with its page found repeat the weakness', () => {
    const h = new HintTracker([]);
    const boss = { id: 'vampire', name: 'THE COUNT', hasPage: true, weakness: 'GARLIC. HE CANNOT STAND THE SMELL.' };
    h.death(0, 0, 'sling', { boss });
    h.death(0, 0, 'sling', { boss });
    expect(h.death(0, 0, 'sling', { boss })?.text).toBe('THE COUNT: GARLIC. HE CANNOT STAND THE SMELL.');
  });

  it('finds every night’s gates, and every hint can be drawn', () => {
    for (const [id, json] of Object.entries(LEVEL_JSON)) {
      const map = new TileMap(json);
      const tiles = [];
      for (let ty = 0; ty < map.height; ty++) for (let tx = 0; tx < map.width; tx++) tiles.push({ kind: map.kindAt(tx, ty), x: tx * 16, y: ty * 16 });
      const gates = findGates(tiles, map.objects);
      if (id !== 'finale') expect(gates.length, id).toBeGreaterThan(0);
      for (const g of gates) {
        const h = new HintTracker([g]);
        for (let i = 0; i < 3; i++) {
          const hint = h.death(g.x, g.y, g.kind === 'vent' ? 'big' : 'little');
          if (hint) expect(missingGlyphs('bodySoft', hint.text)).toEqual([]);
        }
      }
    }
  });
});
