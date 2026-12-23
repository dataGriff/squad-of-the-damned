/**
 * Nights 1–5 and the finale (#29, #31, #32, #33) as level sources. The export
 * script turns these into Tiled JSON; the game loads that JSON. Each night
 * declares which kids it requires (#19) — a test checks the map really does.
 */
import type { LevelSource } from '../../engine/tilemap';
import * as S from './segments';
import * as P from './setpieces';

export interface NightDef {
  id: string;
  number: number;
  title: string;
  /** Short place name for the treehouse menu. */
  short: string;
  boss: string;
  page: string;
  song: string;
  requiredKids: string[];
  source: LevelSource;
}

const ARENA_W = 16;

export type Part = S.Seg | P.Piece;
const rowsOf = (p: Part): S.Seg => ('rows' in p ? p.rows : p);
/** What each night is built from (before its arena), for the shared-screens test. */
export const NIGHT_PARTS: Record<string, Part[]> = {};

/**
 * Build a night: segments and set pieces (#71), then the arena, then the exit
 * corridor. Set-piece zones are offset to where their piece lands, and each
 * `n` becomes the night's field-notes page.
 */
/** What fills the space around one-screen parts in a taller night: rock indoors, sky outdoors (#72). */
const FILL: Record<string, string> = { mansion: '#', sewer: '#', drain: '#', hotel: '#', graveyard: '.', suburb: '.' };

function night(id: string, theme: string, parts: Part[], arena: S.Seg, boss: string, fieldPages: string[], props: Record<string, string | number | boolean> = {}): LevelSource {
  NIGHT_PARTS[id] = parts;
  // a night is as tall as its tallest part; the rest sit on the ground (or at the top) and are padded (#72)
  const H = Math.max(S.ROWS, ...parts.map((p) => rowsOf(p).length));
  const at = (p: Part): 'top' | 'bottom' => (!Array.isArray(p) && p.at) || 'bottom';
  const top = (p: Part) => (at(p) === 'top' ? 0 : H - rowsOf(p).length);
  const fill = FILL[theme] ?? '#';
  const body = [...parts.map((p) => S.pad(rowsOf(p), H, fill, at(p))), S.pad(arena, H, fill), S.pad(S.ARENA_EXIT, H, fill)];
  const rows = S.cat(...body);
  const objects: NonNullable<LevelSource['objects']> = [];
  let tx = 0;
  for (const p of parts) {
    if ('zones' in p) for (const z of p.zones) objects.push({ ...z, tx: z.tx + tx, ty: z.ty + top(p) });
    tx += rowsOf(p)[0].length;
  }
  objects.unshift({ type: 'arena', tx, ty: H - 1, w: ARENA_W * 16, h: 240, props: { boss } });
  const pages = [...fieldPages];
  rows.forEach((r, y) => {
    for (let x = r.indexOf('n'); x >= 0; x = r.indexOf('n', x + 1)) {
      const page = pages.shift();
      if (!page) throw new Error(`${id}: more n than field-notes pages`);
      objects.push({ type: 'page', tx: x, ty: y, props: { page } });
    }
    rows[y] = r.replace(/n/g, '.');
  });
  if (pages.length) throw new Error(`${id}: field-notes pages with nowhere to go: ${pages}`);
  return { id, theme, rows, objects, props };
}

export const NIGHTS: NightDef[] = [
  {
    id: 'night1',
    number: 1,
    short: 'ELM ST',
    title: 'NIGHT 1: THE HOUSE ON ELM ST',
    boss: 'vampire',
    page: 'vampire',
    song: 'night1',
    requiredKids: ['garlic', 'little'],
    source: night('night1', 'mansion', [S.START, P.MN_STAIRS, P.MN_FIREPLACE, S.FLAT_BATS, P.MN_BALLROOM, P.MN_LIBRARY, P.MN_ATTIC, P.MN_CELLAR, P.MN_LATCH, P.SECRET_NOTES], S.ARENA_VAMPIRE, 'vampire', ['armour', 'bat']),
  },
  {
    id: 'night2',
    number: 2,
    short: 'THE GRAVEYARD',
    title: 'NIGHT 2: THE OLD GRAVEYARD',
    boss: 'giant',
    page: 'giant',
    song: 'night2',
    requiredKids: ['sling', 'big'],
    source: night('night2', 'graveyard', [S.START, P.GY_GRAVES, P.GY_CRYPT, S.FLAT_BATS, P.GY_FOG, P.GY_LIGHTNING, P.GY_SHAFT, P.GY_CURTAIN, P.SECRET_NOTES], S.ARENA_GIANT, 'giant', ['ghost', 'hand']),
  },
  {
    id: 'night3',
    number: 3,
    short: 'MAPLE DRIVE',
    title: 'NIGHT 3: FULL MOON OVER MAPLE DRIVE',
    boss: 'wolfman',
    page: 'wolfman',
    song: 'night3',
    requiredKids: ['sling', 'little', 'big'],
    source: night('night3', 'suburb', [S.START, P.SB_ROOFTOPS, S.FLAT_RATS, P.SB_SPRINKLERS, P.SB_GARAGE, P.SECRET_NOTES], S.ARENA_WOLF, 'wolfman', ['crow', 'rat']),
  },
  {
    id: 'night4',
    number: 4,
    short: 'THE MUSEUM',
    title: 'NIGHT 4: UNDER THE MUSEUM',
    boss: 'mummy',
    page: 'mummy',
    song: 'night4',
    requiredKids: ['sling', 'big', 'little'],
    source: night('night4', 'sewer', [S.START, P.SW_BOARDWALK, S.FLAT_FROGS, P.SW_FLOOD, P.SW_SHAFT, P.SW_PIPES, P.SECRET_NOTES], S.ARENA_MUMMY, 'mummy', ['mumrat', 'frog']),
  },
  {
    id: 'night5',
    number: 5,
    short: 'THE STORM DRAIN',
    title: 'NIGHT 5: THE STORM DRAIN',
    boss: 'gill',
    page: 'gill',
    song: 'night5',
    requiredKids: ['big', 'little'],
    source: night('night5', 'drain', [P.high(S.START), P.high(P.DR_CURRENT), P.high(S.FLAT_BATS), P.DR_DROP, P.DR_SURGE, P.DR_OUTFLOW, P.SECRET_NOTE], S.ARENA_GILL, 'gill', ['eel'], { water: true }),
  },
  {
    id: 'night6',
    number: 6,
    short: 'HILL ST',
    title: 'NIGHT 6: THE HOTEL ON HILL ST',
    boss: 'invisible',
    page: 'invisible',
    song: 'night6',
    requiredKids: ['garlic', 'big'],
    source: night('night6', 'hotel', [P.high(S.START), P.high(P.HT_LOBBY), P.high(P.HT_CORRIDOR), P.HT_STAIRWELL, P.HT_CHUTE, P.HT_SERVICE, P.SECRET_NOTES], S.ARENA_INVISIBLE, 'invisible', ['guest', 'suitcase']),
  },
];

/** The finale (#28): a single graveyard screen around the portal, five seals (one per kid, and the Invisible Man's), 90 seconds. */
export const FINALE: LevelSource = {
  id: 'finale',
  theme: 'graveyard',
  rows: [
    '################################################',
    '#..............................................#',
    '#..............................................#',
    '#..............................................#',
    '#..............................................#',
    '#..............................................#',
    '#..............................................#',
    '#...---..........................---...........#',
    '#..............................................#',
    '#......---....................---..............#',
    '#..............................................#',
    '#.........---..............---..............#..#',
    '#...........................................#..#',
    '#.C.........P.........L.....g...O...........v..#',
    '################################################',
  ],
  objects: [
    { type: 'seal', tx: 1, ty: 6, props: { need: 'shot' } },
    { type: 'seal', tx: 38, ty: 13, props: { need: 'bomb' } },
    { type: 'seal', tx: 46, ty: 13, props: { need: 'vent' } },
    { type: 'seal', tx: 5, ty: 13, props: { need: 'crate' } },
    // the Invisible Man's seal (#80): floured, then shot
    { type: 'seal', tx: 17, ty: 13, props: { need: 'unseen' } },
  ],
  props: { finale: true, timer: 90 },
};

export const ALL_LEVELS: LevelSource[] = [...NIGHTS.map((n) => n.source), FINALE];
export const NIGHT_BY_ID: Record<string, NightDef> = Object.fromEntries(NIGHTS.map((n) => [n.id, n]));

/**
 * A boss-rush stage (#82): a night's arena on its own, cut out of the night,
 * with a few steps of floor to walk in from. Built at run time.
 */
export function rushStage(n: NightDef): LevelSource {
  const src = n.source;
  const arena = src.objects!.find((o) => o.type === 'arena')!;
  const H = src.rows.length;
  const top = H - S.ROWS;
  const ENTRY = 3;
  const rows = src.rows.slice(top).map((r, y) => {
    const a = r.slice(arena.tx, arena.tx + ARENA_W);
    // the arena's own left edge, carried out three tiles (terrain only), with the start on the floor
    const edge = a[0] === '#' ? '#' : '.';
    return (y === S.ROWS - 3 ? '.P.' : edge.repeat(ENTRY)) + a;
  });
  const objects: NonNullable<LevelSource['objects']> = [{ type: 'arena', tx: ENTRY, ty: S.ROWS - 1, w: ARENA_W * 16, h: 240, props: { boss: n.boss } }];
  for (const o of src.objects!) if (o.type !== 'arena' && o.tx >= arena.tx && o.tx < arena.tx + ARENA_W && o.ty >= top) objects.push({ ...o, tx: o.tx - arena.tx + ENTRY, ty: o.ty - top });
  return { id: `rush-${n.id}`, theme: src.theme, rows, objects, props: { ...src.props } };
}
