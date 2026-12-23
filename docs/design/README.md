# Level design docs (#29)

For how the game looks (palette, type, layout, UI kit, sprites and the checks behind them), see the [art bible](art-bible.md).

One document per night. Each covers the beats, the night's gimmick, which kids
are required (and why that holds mechanically), the boss, and where the manual
pages are. The `requiredKids` list in `src/game/levels/nights.ts` must agree
with these docs; `test/levels.test.ts` checks the map actually enforces it.

| Night | Theme | Boss | Required kids |
|---|---|---|---|
| [1 — The House on Elm St](night1.md) | mansion | The Count | Mo (garlic), Pip (vent) |
| [2 — The Old Graveyard](night2.md) | graveyard | The Stitched Giant | Casey (lanterns), Bruno (cracked wall, crate) |
| [3 — Full Moon over Maple Drive](night3.md) | suburb | The Wolfman | Casey (silver), Pip (vent), Bruno (crate) |
| [4 — Under the Museum](night4.md) | sewer | The Mummy | Casey (valves), Bruno (cracked wall), Pip (vent) |
| [5 — The Storm Drain](night5.md) | storm drain | The Gill Creature | Bruno (sluice, cracked wall), Pip (vent) |
| [6 — The Hotel on Hill St](night6.md) | hotel | The Invisible Man | Mo (flour), Bruno (service door) |
| [Midnight — The Portal](finale.md) | graveyard | — | all four |

## Shared rules

- **Screen** 256×240, 16px tiles, every night is one screen tall and 17–18 screens wide.
- **Checkpoints** are streetlamps. Touching one lights it, refills the shared HP and saves silver.
- **Lives** three per night; losing them all offers *Continue* from the last lamp.
- **Pages** the boss's own page is always on the main path, behind the night's gating obstacle. Field-note pages (bats, hands, frogs, rats) live in secret rooms reached through a vent.
- **Arena** 16 tiles wide, camera locked, side walls seal when the boss wakes and open when it falls. The exit door opens only once `bossActive` is null.
- **Knowledge gating** a boss takes damage from its weakness only after its page is collected (#36). Without the page the fight is survivable but unwinnable — the HUD shows a grey bar and the hits spark off, which is the cue to go find the page.

## Set pieces (#71)

Each night is built mostly from its own set pieces (`src/game/levels/setpieces.ts`), authored on a grid, and at most a third of its screens are shared segments (a test checks this). The mechanics behind them are in `src/game/setpieces.ts`:

| Mechanic | Night | What it does |
|---|---|---|
| Crumbling floor `=` | 1, 4 | gives way 0.45 s after you stand on it, back 3 s later |
| Chandelier `J` | 1 | shoot it from a balcony; it crushes whatever is below |
| Fog (zone) | 2 | hides what is in it except close around you |
| Phantom platform `%` | 2 | a one-way plank seen only in a lightning flash (and a faint outline) |
| Sprinkler (zone) | 3 | sprays on a cycle and knocks you back, without damage |
| Flood (zone) | 4 | slime rises behind you once you step in; under it, it hurts |
| Current (zone) | 5 | pushes you one way while you're in the water |
| Surge (zone) | 5 | the channel floods on a cycle; a rumble and `!` warn you |

`src/game/levels/reach.ts` searches every level for where a kid can stand, using jump heights rounded down from the real physics, vents, ladders, crawl spaces and swapping. `test/reach.test.ts` fails if any page, lamp, exit or arena can't be reached. It treats moving parts as their steady state, so timing still needs a playtest.

## Upgrades and their gates (#74)

Each of the first four bosses teaches one kid a trick (`src/game/upgrades.ts`), and each trick opens a gate in a night that is already cleared. Behind every gate is a keepsake: four in all, counted on the treehouse squad screen and per night in the night list.

| Upgrade | Kid | From | How | Its gate |
|---|---|---|---|---|
| Ricochet | Casey | The Count (1) | shots bounce once off a wall | the vault latch, Night 1 (`R` latch, `I` bars) |
| Lingering cloud | Mo | The Giant (2) | the garlic cloud hangs for 2 s, stunning whatever wanders in | the bat crypt, Night 2 (`&` bats) |
| Ground pound | Bruno | The Wolfman (3) | down in the air: drop hard, break cracked floors, stun what's close | the cellar, Night 1 (`x` cracked floor) |
| Wall jump | Pip | The Mummy (4) | hold towards a wall in the air to cling, jump to kick off it | the mausoleum chimney, Night 2 (`w` marks its foot) |

The trick is introduced by a panel at the end of its night's after-chapter. At a gate, a hint says how to use the trick once you have it, or who teaches it until then. Save v4 stores `upgrades` and `keepsakes`; a v3 save gets the upgrades for the nights it has cleared.

`reach.ts` keeps every gate shut unless it is given the upgrade. `test/upgrades.test.ts` proves each keepsake is out of reach without its own upgrade (even with the other three) and in reach with it, and that every night can still be finished with no upgrades at all.

## Vertical sections (#72)

A night is as tall as its tallest part: one screen, or two where it has a
vertical section. Every other part keeps its one-screen shape and `night()`
pads it, sitting on the ground (rock above, indoors; sky outdoors) or, wrapped
in `high()`, at the top. The arena is always on the bottom screen.

| Night | Section | Shape |
|---|---|---|
| 1 | `MN_ATTIC` | up the stairwell, across the attic, drop down the far side |
| 4 | `SW_SHAFT` | up a long ladder, along the pipe tunnel, drop into the water |
| 5 | `DR_DROP` | the night starts on the top screen; down the outflow to the channels |

The camera has a vertical dead-zone, leads a long fall, and looks up or down
when you hold the direction standing still (after 0.45 s, so ladders and
crouching come first). Outdoor skylines sink with parallax as you climb, and
indoor walls repeat a storey per screen. `test/vertical.test.ts` proves each
climb is on the route: wall off the top screen and the arena can't be reached.
Capture shots: `vertical-attic`, `vertical-shaft`, `vertical-drop`.

## Cards, results and ranks (#75)

Three monster cards per night (`src/game/cards.ts`), placed as `card` zones
in each night's own pieces, never in shared segments. Each sits within a jump
of somewhere you can stand, but off the line you'd run. Two need an upgrade:
the bat card shares Night 1's cellar (ground pound) and the grave hand card
shares Night 2's chimney alcove (wall jump). `test/results.test.ts` checks
every card is reachable, with and only with what it needs.

| Night | Cards (where) |
|---|---|
| 1 | Count (above the stairs gallery), armour (right ballroom balcony), bat (the cellar, pound) |
| 2 | Giant (inside the crypt), ghost (over the lightning spikes), grave hand (chimney alcove, cling) |
| 3 | Wolfman (by the chimney), crow (above the sprinkler ledge), rat (over the workbench) |
| 4 | Frog (over the boardwalk), Mummy (jump the shaft tunnel's hole), mummified rat (over the pipe) |
| 5 | Eel (down the outflow), the squad (on a surge pillar), Gill Creature (above the outflow ledge) |

After a night, the results screen shows time (in play only), par, deaths,
pages, cards and silver, and a rank from points (`src/game/results.ts`): two
each for time (under par, or 1.5 × par for one), deaths (none, or two or
fewer for one) and cards (all three, or any for one), and one for all the
night's pages. 7 is S, 5 A, 3 B, 1 C, else D. Par is 0.8 s a tile.
Each field of a night's best is kept separately.

## Two-player co-op (#77)

Co-op is a second `Player` (`p2 = true`) on its own `InputState` (`Game.input2`), not a second squad.

- **Who's who.** Player one's kid is the squad's active kid, as before. Player two wears another unlocked kid and swaps among those player one isn't wearing (and player one skips theirs). Hearts, silver, lives and pages stay shared, so the squad is still one squad. With one kid unlocked there's no player two.
- **Controls.** Options → Player 2: *Keyboard* gives player two the right half of the keyboard (`DEFAULT_P2_BINDINGS`) and player one's keyboard ignores those codes (`Game.applyCoop`); *Gamepad 2* gives player two pad index 1 and player one's gamepad skips it. Player two's keys remap on the Remap Keys screen (left/right switches player) and save as `bindings2`.
- **The world sees both.** Hazards, contact damage, pickups, cards, keepsakes and set-piece pushes loop over `world.players` or ask `world.playerIn(rect)`; enemies and bosses aim at `world.nearestPlayer(x, y)`. A few stay player one's on purpose: the fog's reveal circle, the Mummy's pin (its escape is player one's swap) and the winch reads player two's own kid.
- **Camera.** `coopFocus` frames the midpoint, a quarter of the way toward whoever is ahead. When they're too far apart for one screen it follows the leader. The `Tether` marks the player left off screen with an arrow at the edge in their colour (accent for one, good for two) and pulls them to the leader after 2 s, once the leader is on the ground. Player two falling out of the level costs a heart and brings them back beside player one; player one falling out is still the end of that life.
- **HUD.** Player two's portrait is lit in their palette with a good-coloured frame; small `1`/`2` badges mark which is whose.

Tests: `test/coop.test.ts` (two input sources to two players, swap exclusion, shared hearts, pickups, the fall, the camera and the tether). Shots: `coop`, `coop-stray`.

## Segment vocabulary

Nights are assembled from `src/game/levels/segments.ts`:

| Segment | Teaches / requires |
|---|---|
| `STEPS` | one-way platforms, jump-through, drop-through (down + jump) |
| `LADDER_WALL` | ladders, climbing off the top |
| `CRAWL` | crouch and crawl under a 1-tile ceiling |
| `VENT_PAGE` | **Pip**: only a small body passes vent tiles |
| `CRACKED` | **Bruno**: punch through a 5-tile cracked wall |
| `CRATE_LEDGE` | **Bruno**: push the crate to climb a 3-tile wall (Pip can double-jump it) |
| `STEPS` | one-way platforms two tiles apart; a 1-tile pillar hop at the end |
| `HIGH_SILVER` | bonus silver, crate or double jump |
| `SECRET_ROOM` | hidden room above two vents, platforms up to it |
| `GAP_SPIKES` / `GAP_WATER` | running jumps; water slows you |
| `FLAT_*` | enemy introductions (rats, bats, hands, frogs) |
