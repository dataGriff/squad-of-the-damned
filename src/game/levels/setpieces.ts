/**
 * Signature set pieces (#71): screens built around something only that
 * night's place has, authored on a grid rather than as raw strings. Most are
 * two screens wide. Each night also gets its own gate screen (the vent,
 * cracked wall or crate that a particular kid must open) holding the boss's
 * manual page. Fog, floods, currents and surges are zones with a size, so
 * they travel with the piece as `zones`.
 *
 * Legend (see CHAR_TO_GID / CHAR_TO_OBJECT in engine/tilemap.ts): # solid,
 * - one-way platform, H ladder, X cracked wall, ^ spikes, v vent, ~ water,
 * = crumbling floor, % phantom platform, | pillar, , ; " decoration;
 * P player, L lamp, M boss page, n field-notes page, S silver, h heart,
 * r rat, b bat, z hand, f frog, C crate, J chandelier, K secret;
 * upgrade gates (#74): x cracked floor, I iron bars, & bat curtain, R latch,
 * w the foot of a wall-jump shaft. Keepsakes are zones (they carry an id).
 */
import { ROWS, seg, type Seg } from './segments';

export interface Zone {
  type: string;
  /** Left tile, and the bottom tile row (objects stand on their bottom row). */
  tx: number;
  ty: number;
  /** Size in pixels. */
  w: number;
  h: number;
  props?: Record<string, string | number | boolean>;
}

export interface Piece {
  rows: Seg;
  zones: Zone[];
  /** Where a one-screen piece sits in a taller night (#72): on the ground (default) or at the top. */
  at?: 'top' | 'bottom';
}

/** A grid to draw a piece on: empty above, ground on the bottom two rows. `h` rows tall: a screen, or more for a vertical section (#72). */
class Grid {
  cells: string[][];
  zones: Zone[] = [];
  constructor(
    readonly w: number,
    readonly h = ROWS,
  ) {
    this.cells = Array.from({ length: h }, (_, y) => Array(w).fill(y >= h - 2 ? '#' : '.'));
  }
  put(x: number, y: number, ch: string): this {
    if (x < 0 || x >= this.w || y < 0 || y >= this.h) throw new Error(`put outside the piece: ${x},${y}`);
    this.cells[y][x] = ch;
    return this;
  }
  row(x0: number, x1: number, y: number, ch: string): this {
    for (let x = x0; x <= x1; x++) this.put(x, y, ch);
    return this;
  }
  col(x: number, y0: number, y1: number, ch: string): this {
    for (let y = y0; y <= y1; y++) this.put(x, y, ch);
    return this;
  }
  box(x0: number, x1: number, y0: number, y1: number, ch: string): this {
    for (let y = y0; y <= y1; y++) this.row(x0, x1, y, ch);
    return this;
  }
  /** A sized object covering tiles x0..x1, y0..y1. */
  zone(type: string, x0: number, y0: number, x1: number, y1: number, props?: Zone['props']): this {
    this.zones.push({ type, tx: x0, ty: y1, w: (x1 - x0 + 1) * 16, h: (y1 - y0 + 1) * 16, props });
    return this;
  }
}

function piece(w: number, draw: (g: Grid) => void, h = ROWS): Piece {
  const g = new Grid(w, h);
  draw(g);
  return { rows: seg(g.cells.map((r) => r.join(''))), zones: g.zones };
}

/** A one-screen part placed at the top of a taller night, to descend from (#72). */
export function high(p: Seg | Piece): Piece {
  return 'rows' in p ? { ...p, at: 'top' } : { rows: p, zones: [], at: 'top' };
}

/* ------------------------------------------------------------------ */
/* Night 1: the house on Elm St (mansion)                               */
/* ------------------------------------------------------------------ */

/** A grand staircase over a spiked floor; every step crumbles a moment after you land on it. */
export const MN_STAIRS = piece(32, (g) => {
  g.row(4, 26, 12, '^');
  [[5, 11], [8, 10], [11, 9], [14, 8], [17, 7]].forEach(([x, y]) => g.row(x, x + 1, y, '='));
  g.row(19, 27, 7, '#'); // the gallery
  g.put(22, 6, 'a').put(26, 6, 'L').put(10, 4, 'b');
  g.zone('card', 24, 4, 24, 4, { id: 'card-count' }); // monster card (#75)
});

/** A ballroom: rats on the floor below two chandeliers. Shoot one from the balcony and it lands on them. */
export const MN_BALLROOM = piece(32, (g) => {
  g.put(11, 7, 'J').put(24, 7, 'J');
  g.row(1, 3, 11, '-').row(4, 7, 9, '-'); // left balcony
  g.row(14, 16, 11, '-').row(17, 20, 9, '-'); // right balcony
  for (const x of [9, 12, 22, 26, 29]) g.put(x, 12, 'r');
  g.put(5, 8, 'h').put(30, 12, 'L');
  g.zone('card', 19, 8, 19, 8, { id: 'card-armour' }); // monster card (#75)
});

/** A library: a ladder to the gallery and across the reading room roof; Bruno can break the bookcase into the room. */
export const MN_LIBRARY = piece(32, (g) => {
  for (const x of [1, 5, 13]) g.put(x, 11, ',').put(x, 12, ',');
  g.put(3, 12, 'L').put(15, 12, 'a');
  g.col(8, 8, 12, 'H');
  g.row(9, 15, 8, '-').put(12, 7, 'S').put(13, 4, 'b');
  // the reading room: roof, bookcase door, back wall, and what's inside
  g.row(18, 31, 8, '#');
  g.box(18, 19, 9, 12, 'X');
  g.col(31, 9, 12, '#');
  g.put(23, 12, 'S').put(25, 12, 'K').put(27, 12, 'h').put(21, 11, '"');
});

/** The night's gate: the Count's page behind the fireplace grate. Only Pip fits through. */
export const MN_FIREPLACE = piece(16, (g) => {
  g.box(6, 9, 0, 11, '#');
  g.row(6, 9, 12, 'v'); // the grate
  g.put(4, 11, ';').put(11, 11, ';');
  g.put(12, 12, 'M');
});

/** Vertical section (#72): two screens tall. A wall blocks the hall, so up the stairwell to the attic and down the far side. */
export const MN_ATTIC = piece(
  24,
  (g) => {
    g.box(0, 23, 0, 1, '#'); // the roof
    g.box(11, 13, 7, 27, '#'); // the wall the stairs climb past
    // the stairwell: landings zigzag up, two rows apart
    for (let i = 0; i < 10; i++) g.row(i % 2 ? 6 : 2, i % 2 ? 9 : 5, 26 - i * 2, '-');
    // the attic floor, with a hole down the far side
    g.row(10, 18, 6, '#').row(22, 23, 6, '#');
    g.put(12, 5, 'L').put(16, 5, 'S').put(15, 3, 'b').put(17, 5, ';');
    g.put(18, 16, 'b').put(17, 27, 'r');
  },
  30,
);

/** Upgrade gate (#74, the ground pound): a raised floor with a cracked patch over a sealed cellar. */
export const MN_CELLAR = piece(16, (g) => {
  g.box(3, 12, 11, 12, '#');
  g.box(5, 10, 12, 13, '.'); // the cellar
  g.row(7, 8, 11, 'x');
  g.put(4, 10, ';').put(11, 10, ';');
  g.put(9, 13, 'S').put(5, 13, 'h');
  g.zone('keepsake', 7, 13, 7, 13, { id: 'candlestick' });
  g.zone('card', 10, 13, 10, 13, { id: 'card-bat' }); // monster card (#75)
});

/** Upgrade gate (#74, the ricochet): a vault behind iron bars. Its latch sits flush to a low wall, so only a shot bouncing back off that wall lifts it. */
export const MN_LATCH = piece(16, (g) => {
  g.col(1, 11, 12, '#');
  g.put(2, 12, 'R');
  g.row(5, 6, 11, '-');
  g.row(8, 15, 9, '#'); // the vault
  g.col(8, 10, 12, 'I');
  g.col(15, 10, 12, '#');
  g.put(10, 12, 'S');
  g.zone('keepsake', 12, 12, 12, 12, { id: 'cufflink' });
});

/* ------------------------------------------------------------------ */
/* Night 2: the old graveyard                                           */
/* ------------------------------------------------------------------ */

/** Open graves on raised ground: hands wait in them, and one holds silver. */
export const GY_GRAVES = piece(32, (g) => {
  g.box(0, 31, 11, 12, '#');
  for (const x of [5, 12, 20, 27]) g.box(x, x + 1, 11, 12, '.');
  g.put(5, 12, 'z').put(13, 12, 'S').put(20, 12, 'z').put(28, 12, 'z');
  g.put(16, 10, 'L').put(9, 6, 'b').put(24, 7, 'o');
});

/** A fog bank over a field of hands: you only see them close up. */
export const GY_FOG = piece(32, (g) => {
  for (const x of [6, 10, 14, 18, 22, 26]) g.put(x, 12, 'z');
  g.row(4, 5, 11, '-').row(7, 10, 9, '-').row(13, 16, 9, '-').row(19, 22, 9, '-').row(25, 27, 11, '-');
  g.put(15, 8, 'h').put(18, 5, 'o');
  g.zone('fog', 3, 9, 28, 12); // ground fog, over the hands
});

/** Across a spike pit on planks you only see by lightning. */
export const GY_LIGHTNING = piece(32, (g) => {
  g.put(1, 12, 'L');
  g.row(3, 28, 12, '^');
  for (let x = 4; x <= 25; x += 3) g.row(x, x + 1, 11, '%');
  g.put(16, 8, 'S').put(11, 7, 'o');
  g.zone('card', 25, 8, 25, 8, { id: 'card-ghost' }); // monster card (#75)
});

/** The night's gate: a crypt with a cracked door. Bruno breaks in; the Giant's page is inside. */
export const GY_CRYPT = piece(16, (g) => {
  g.row(4, 12, 6, '#');
  g.col(4, 7, 8, '#');
  g.box(4, 5, 9, 12, 'X');
  g.col(12, 7, 10, '#');
  g.put(8, 12, 'M').put(10, 12, 'z');
  g.zone('card', 6, 10, 6, 10, { id: 'card-giant' }); // monster card (#75)
});

/** Upgrade gate (#74, the wall jump): a mausoleum chimney, two tiles wide and nine tall, to a sealed alcove. */
export const GY_SHAFT = piece(16, (g) => {
  g.col(5, 1, 10, '#');
  g.col(8, 1, 10, '#');
  g.put(8, 2, '.').put(8, 3, '.'); // the way into the alcove
  g.row(5, 13, 1, '#');
  g.row(9, 12, 4, '#');
  g.col(13, 1, 4, '#');
  g.put(6, 12, 'w');
  g.put(10, 3, 'S');
  g.zone('keepsake', 11, 3, 11, 3, { id: 'button' });
  g.zone('card', 12, 3, 12, 3, { id: 'card-hand' }); // monster card (#75)
});

/** Upgrade gate (#74, the lingering cloud): a crypt passage packed with roosting bats. */
export const GY_CURTAIN = piece(16, (g) => {
  g.row(1, 2, 11, '-');
  g.row(4, 15, 9, '#');
  g.box(4, 7, 10, 12, '&');
  g.col(15, 10, 12, '#');
  g.put(10, 12, 'h');
  g.zone('keepsake', 12, 12, 12, 12, { id: 'locket' });
});

/* ------------------------------------------------------------------ */
/* Night 3: Maple Drive (suburb)                                        */
/* ------------------------------------------------------------------ */

/** Over the rooftops: three houses, a chimney, and ladders if you fall between them. */
export const SB_ROOFTOPS = piece(32, (g) => {
  g.row(1, 2, 11, '-'); // the fence
  g.box(3, 9, 9, 12, '#');
  g.col(11, 8, 12, 'H');
  g.box(12, 18, 8, 12, '#');
  g.col(15, 6, 7, '|'); // chimney
  g.col(20, 10, 12, 'H');
  g.box(21, 27, 10, 12, '#');
  g.put(6, 8, 'S').put(17, 7, 'S').put(8, 8, 'c').put(13, 7, 'c').put(26, 9, 'c').put(10, 12, 'r').put(19, 12, 'r').put(14, 4, 'b').put(30, 12, 'L');
  g.zone('card', 18, 5, 18, 5, { id: 'card-wolfman' }); // monster card (#75)
});

/** A lawn of sprinklers: they spray in turn and knock you back, so pick your moment. */
export const SB_SPRINKLERS = piece(32, (g) => {
  [7, 13, 19, 25].forEach((x, i) => g.zone('sprinkler', x, 12, x, 12, { phase: i * 0.8 }));
  g.put(16, 12, 'h').put(10, 9, 'c').put(4, 12, 'S').row(9, 11, 10, '-');
  g.put(2, 12, ',').put(29, 12, ';');
  g.zone('card', 11, 7, 11, 7, { id: 'card-crow' }); // monster card (#75)
});

/** The garage: push the crate to climb the workbench wall, then only Pip fits through the vent to the Wolfman's page. */
export const SB_GARAGE = piece(32, (g) => {
  g.row(6, 25, 6, '#'); // roof
  g.col(6, 7, 10, '#'); // front wall, open at the bottom
  g.put(12, 12, 'C');
  g.col(16, 10, 12, '#'); // the workbench wall
  g.col(25, 7, 11, '#');
  g.put(25, 12, 'v');
  g.put(28, 12, 'M').put(20, 12, 'r');
  g.zone('card', 17, 7, 17, 7, { id: 'card-rat' }); // monster card (#75)
});

/* ------------------------------------------------------------------ */
/* Night 4: under the museum (sewer)                                    */
/* ------------------------------------------------------------------ */

/** A rotting boardwalk over slime and spikes: keep moving, it gives way behind you. */
export const SW_BOARDWALK = piece(32, (g) => {
  g.row(4, 27, 13, '^');
  g.row(4, 27, 12, '~');
  g.row(3, 28, 11, '=');
  g.put(16, 9, 'S').put(12, 12, 'f').put(30, 12, 'L');
  g.zone('card', 25, 8, 25, 8, { id: 'card-frog' }); // monster card (#75)
});

/** Climb out as the slime rises behind you. */
export const SW_FLOOD = piece(32, (g) => {
  g.put(1, 12, 'L');
  g.col(4, 8, 12, 'H');
  g.row(5, 9, 8, '-');
  g.row(11, 14, 6, '-');
  g.row(15, 23, 4, '#');
  g.put(19, 3, 'S').put(22, 3, 'm');
  g.zone('flood', 2, 3, 23, 12, { speed: 12 });
});

/** Pipe works: Bruno breaks the collapsed culvert, a crawl under the pipes, then Pip through the vent to the Mummy's page. */
export const SW_PIPES = piece(32, (g) => {
  g.col(8, 0, 8, '#');
  g.box(8, 8, 9, 12, 'X');
  g.row(12, 17, 11, '#');
  g.put(14, 12, 'm');
  g.col(21, 0, 11, '#');
  g.put(21, 12, 'v');
  g.put(25, 12, 'M').put(28, 12, 'L');
  g.put(3, 11, ';').put(18, 12, ';');
  g.zone('card', 16, 8, 16, 8, { id: 'card-mumrat' }); // monster card (#75)
});

/** Vertical section (#72): two screens tall. Up a long ladder to the pipe tunnel, along it, and drop into the water on the far side. */
export const SW_SHAFT = piece(
  24,
  (g) => {
    g.box(0, 23, 0, 2, '#'); // the tunnel roof
    g.box(10, 12, 8, 27, '#');
    g.col(4, 4, 27, 'H');
    g.row(5, 8, 20, '-').row(5, 8, 14, '-').row(5, 9, 8, '-'); // rests on the way up, and the step off the top
    g.row(10, 17, 8, '#').row(21, 23, 8, '#'); // the tunnel floor, open over the drop; jump it for the card (#75)
    g.row(13, 22, 27, '~');
    g.put(14, 7, 'L').put(16, 7, 'S').put(19, 4, 'b').put(8, 11, 'b').put(17, 27, 'f').put(21, 7, ';');
  g.zone('card', 23, 7, 23, 7, { id: 'card-mummy' }); // monster card (#75)
  },
  30,
);

/* ------------------------------------------------------------------ */
/* Night 5: the storm drain                                             */
/* ------------------------------------------------------------------ */

/** A channel against the current, with islands to catch your breath on. */
export const DR_CURRENT = piece(32, (g) => {
  g.row(2, 29, 12, '~');
  g.box(9, 10, 11, 12, '#').box(19, 20, 11, 12, '#');
  g.put(10, 10, 'f').put(24, 12, 'f').put(15, 8, 'S').put(5, 12, 'e').put(15, 12, 'e');
  g.zone('current', 2, 12, 29, 12, { force: -50 });
});

/** The channel floods in surges: run between the pillars while it's calm. */
export const DR_SURGE = piece(32, (g) => {
  g.put(1, 12, 'L');
  for (const x of [7, 16, 25]) g.row(x - 1, x, 10, '-').box(x + 1, x + 2, 8, 12, '#');
  g.put(17, 7, 'h');
  g.zone('card', 27, 6, 27, 6, { id: 'card-squad' }); // monster card (#75)
  g.zone('surge', 3, 9, 30, 12, { dir: -1 });
});

/** The outflow: Bruno breaks the fallen grate, Pip squeezes through the vent to the Gill creature's page. */
export const DR_OUTFLOW = piece(32, (g) => {
  g.col(10, 0, 8, '#');
  g.box(10, 10, 9, 12, 'X');
  g.row(13, 17, 10, '-');
  g.put(15, 9, 'S');
  g.col(22, 0, 11, '#');
  g.put(22, 12, 'v');
  g.put(26, 12, 'M').put(29, 12, 'L');
  g.zone('card', 17, 8, 17, 8, { id: 'card-gill' }); // monster card (#75)
});

/* ------------------------------------------------------------------ */
/* Night 6: the hotel on Hill St (#80)                                  */
/* ------------------------------------------------------------------ */

/** The lobby: a reception desk with a bell, luggage that isn't all luggage, a gallery above. */
export const HT_LOBBY = piece(32, (g) => {
  g.box(11, 15, 11, 12, '#'); // the desk
  g.row(3, 8, 9, '-').row(18, 24, 8, '-').row(26, 29, 10, '-');
  g.put(6, 12, 'k').put(21, 12, 'k').put(27, 12, 'k');
  g.put(21, 7, 'S').put(17, 12, 'L');
  g.zone('card', 28, 9, 28, 9, { id: 'card-guest' }); // monster card (#75)
});

/** The corridor: a low ceiling, numbered doors, and guests you only see by their footprints and their tea. */
export const HT_CORRIDOR = piece(32, (g) => {
  g.box(0, 31, 0, 5, '#');
  for (const x of [4, 12, 20, 28]) g.put(x, 12, 'D');
  g.put(9, 12, 'u').put(23, 12, 'u');
  g.row(14, 17, 9, '-').put(15, 8, 'h');
});

/** Vertical section (#72): down the stairwell, two screens tall, landing by landing. */
export const HT_STAIRWELL = piece(
  24,
  (g) => {
    g.box(0, 3, 13, 29, '#'); // the top landing you come off
    g.box(20, 23, 0, 24, '#'); // the far wall; the way on is at the bottom
    g.row(5, 8, 17, '-').row(11, 14, 20, '-').row(5, 8, 23, '-').row(14, 18, 24, '-');
    g.put(10, 27, 'k').put(7, 22, 'S').put(16, 27, 'u');
  },
  30,
);

/** Upgrade gate (#74, the wall jump): the laundry chute. Only Pip's wall jump climbs it, to a card on the shelf. */
export const HT_CHUTE = piece(16, (g) => {
  g.col(5, 1, 10, '#');
  g.col(8, 1, 10, '#');
  g.put(8, 2, '.').put(8, 3, '.'); // the way onto the shelf
  g.row(5, 13, 1, '#');
  g.row(9, 12, 4, '#');
  g.col(13, 1, 4, '#');
  g.put(6, 12, 'w');
  g.put(10, 3, 'S');
  g.zone('card', 12, 3, 12, 3, { id: 'card-suitcase' }); // monster card (#75)
  g.put(12, 12, 'k');
});

/** The service door: Bruno breaks it in; the Invisible Man's page is in the linen room behind it. */
export const HT_SERVICE = piece(32, (g) => {
  g.col(10, 0, 8, '#');
  g.box(10, 10, 9, 12, 'X');
  g.row(13, 17, 10, '-');
  g.put(15, 9, 'S');
  g.put(20, 12, 'M').put(25, 12, 'k').put(29, 12, 'L');
  g.zone('card', 17, 8, 17, 8, { id: 'card-invisible' }); // monster card (#75)
});

/* ------------------------------------------------------------------ */
/* Shared                                                               */
/* ------------------------------------------------------------------ */

const E = '................';
const G = '################';
/** Vertical section (#72): two screens tall, entered at the top. Down the outflow on ledges into a channel that surges. */
export const DR_DROP = piece(
  24,
  (g) => {
    g.box(0, 3, 13, 29, '#'); // the lip you come over
    g.box(20, 23, 0, 24, '#'); // the far wall; the way on is at the bottom
    g.row(5, 8, 17, '-').row(11, 14, 20, '-').row(5, 8, 23, '-').row(14, 18, 24, '-');
    g.row(4, 19, 27, '~');
    g.put(12, 27, 'e').put(10, 15, 'b').put(7, 22, 'S');
  g.zone('card', 18, 21, 18, 21, { id: 'card-eel' }); // monster card (#75)
    g.zone('surge', 4, 24, 23, 27, { dir: -1 });
  },
  30,
);

/** The secret room from segments.ts, with field-notes pages in it: the night's signature enemy (#73) first. */
export const SECRET_NOTES: Seg = seg([E, E, '..############..', '..#..........#..', '..#.Sn....nS.#..', '..#..........#..', '..###v####v###..', E, '.........---....', E, '......---.......', E, E, G, G]);
export const SECRET_NOTE: Seg = seg([E, E, '..############..', '..#..........#..', '..#.S..n...S.#..', '..#..........#..', '..###v####v###..', E, '.........---....', E, '......---.......', E, E, G, G]);
