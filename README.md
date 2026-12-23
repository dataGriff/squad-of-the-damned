# Squad of the Damned

8-bit platformer. A squad of four kids versus the classic public-domain monsters, one night per monster, ending at a graveyard portal that has to be closed before midnight.

- **Stack:** Vite / TypeScript / Vitest, Canvas 2D (+ optional WebGL CRT pass), Web Audio, Tauri for desktop
- **Constraints:** 256×240 logical screen, 16px tiles, 4 colours per sprite, 2-button controls

## Play

- **In the browser:** https://datagriff.github.io/squad-of-the-damned/ (deployed from `main`). Use your browser's *Install app* / *Add to Home Screen* to play it like an app, offline included.
- **Desktop:** Windows, macOS and Linux builds are attached to each [release](https://github.com/dataGriff/squad-of-the-damned/releases).
- **From source:**

```
npm install
npm run dev        # http://localhost:5173
```

| Action | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Move | Arrows / WASD | D-pad / left stick | d-pad |
| Jump | Z / Space / K | A | A |
| Ability | X / J / Shift | X | B |
| Swap kid | C / L / Tab | B / RB | SW |
| Pause / menu | Enter / Esc / P | Start | ‖ |
| Fire silver | Up + ability (Casey) | | |
| Charged shot | hold ability (Casey) | | |
| Drop through platform | Down + jump | | |
| Look up / down | hold Up / Down, standing still | | |

**Hold swap** to pick a kid instead of cycling. **Options → Assist** has game speed (100/85/70%), two extra hearts, infinite lives, a longer or no finale timer, half boss hits and on-screen captions for sound cues; none of it locks anything away. If you seem stuck (three deaths in one spot, 45 seconds at a vent or crate with the wrong kid, or hits sparking off a boss whose page you haven't found) a hint names the kid or the page you need; turn hints off in Assist. Keys are remappable in Options.

The title screen has **three save slots**, each showing nights cleared, completion and playtime. Every night hides **three monster cards** off the main path (some only a kid's upgrade reaches), and ends on a **results screen**: time against par, deaths, pages, cards and silver, ranked S to D. The treehouse night list shows each night's best rank and cards found.

**Six nights:** Elm St (the Count), the graveyard (the Stitched Giant), Maple Drive (the Wolfman), the museum (the Mummy), the storm drain (the Gill Creature) and the hotel on Hill St (the Invisible Man, #80), whom you only see by his footprints until Mo's garlic flour coats him. Then midnight at the portal.

**After midnight (#82):** once the portal is closed, the treehouse adds *After Midnight*. **Boss rush** runs all six bosses back to back on one heart pool against the clock. **Time attack** races any night, and its best time shows on the night list. **Midnight mode** replays a night the hard way: one heart per kid, no lamps, faster monsters, and every boss starts in its last phase. Find every manual page to open the **extras**: a sound test (every song at every layer, every stinger and effect) and an art gallery of every sprite.

**Music that keeps up (#81):** each night's tune picks up a driving drum part as you near the arena or run low on hearts; the boss theme adds a part and speeds up at each phase; the finale races its last 30 seconds. Changes land on the beat, so nothing stops. Short stingers mark a page found, a lamp lit, a night cleared and an upgrade earned, and each kid has their own voice blip on swap and when hurt.

**Two players:** Options → Player 2 sets local co-op. *Keyboard* puts player two on the right half (arrows to move, `/` jump, `.` ability, `,` swap, Backspace pause; remap them under Remap Keys → right) and player one keeps WASD. *Gamepad 2* gives player two the second pad. Player two wears a different kid from player one and swaps among the rest; hearts, silver and lives are shared. The camera frames both; if one falls a screen behind, an arrow marks them and after two seconds they're pulled to the other.

Dev keys: **F3** death heatmap, **F9** start/stop GIF recording.

## The squad

| Kid | Ability | Upgrade (beat this boss) |
|---|---|---|
| **Casey** | Slingshot. Pebbles are infinite; silver shot is limited and the only thing that hurts the Wolfman. Hold to charge. | Ricochet: shots bounce once off walls (the Count) |
| **Mo** | Garlic bombs on an arc; the cloud stuns everything in it. | Lingering cloud: it hangs for 2 seconds (the Giant) |
| **Bruno** | Pushes crates, punches through cracked walls, breaks the sluice gate. | Ground pound: down in the air breaks cracked floors (the Wolfman) |
| **Pip** | Fits through vents, double jumps. | Wall jump: cling to walls and kick off them (the Mummy) |

Each upgrade opens a gate in a night you've already cleared, with a keepsake behind it.

The squad shares one HP pool. Swapping is instant with a freeze-frame and flash, and is refused if the new kid would not fit where you are standing.

## Art

Everything is drawn into a 256×240 buffer under NES rules: 16px tiles, every sprite at most 4 colours (transparent + 3) from a master palette of genuine 2C02 entries, no alpha blending.

- **Characters** (`src/game/art/kids.ts`, `monsters.ts`, `items.ts`): hand-placed pixels plus shape helpers, with rim lighting so dark silhouettes read on dark backgrounds.
- **Auto-tiles** (`src/game/art/autotiles.ts`): solid tiles pick a surface lip, corners and edge shading from their neighbours, plus one of four fill variants. Platforms, ladders, spikes, vents and water have per-theme versions.
- **Parallax backdrops** (`src/game/art/backdrops.ts`): dithered skies, a moon and halo, and 3–6 depth layers per theme, generated with the `PixelArt` helper (`src/engine/pixelart.ts`: Bayer dithering, shapes, outlines, seamless wrapping).
- **Effects without alpha**: checkerboard dither for flashes and lamplight, flicker for boss deaths, and an NES-style palette-step fade (`src/engine/fade.ts`) on scene changes and respawns.

`npm run check:palette` covers all 1,668 generated and hand-drawn sprites, in every palette they are drawn in.

![Before and after the art pass](docs/screenshots/art-pass-before-after.png)

### Art pass 2

- **Animated kids** (`src/game/art/kids.ts`): each kid is a rig (head plus posed limbs) with 8-frame idle and run cycles, jump/apex/fall/land, crawl, climb and hurt, plus per-kid moves (Casey aims, Pip flips, Bruno punches). Big and Little are drawn at their own scale.
- **Boss animation** (`src/game/bosses/`): every attack has a wind-up frame, hits get a reaction pose, and each boss has its own defeat scene: the Count bursts into bats, the Giant sits down, the Wolfman turns back into a man.
- **Palette cycling and lightning** (`src/game/palette.ts`, `src/game/backdrop.ts`): water, flames and lamps cycle colours. Storm nights flash to a strike palette and then thunder, with a reduced-flash option.
- **Set dressing** (`src/game/art/props.ts`, `src/game/dressing.ts`): seeded props (mailboxes, headstones, suits of armour, barrels, traffic cones) behind the play area, and foreground silhouettes in front of it.
- **Landmarks** (`src/game/art/landmarks.ts`): a hand-drawn skyline piece per night, such as the Grey house, the church, the water tower, the museum and the mansion staircase.
- **Story screens** (`src/game/story.ts`): typewriter panels before and after each night, and STORY SO FAR in the hub.
- **Polish**: sprite particles instead of single pixels, a bold display font for headings, and a framed HUD with icons.

![Art pass 2](docs/screenshots/art-pass-2.png)

![The squad](docs/screenshots/kids.png)

### Design framework

The rules behind the look are code, and checks enforce them. The [art bible](docs/design/art-bible.md) explains how to work within them. The style guide (`/styleguide.html` in `npm run dev`) shows them, drawn by the game itself.

- **Colour tokens** (`src/game/design/tokens.ts`): the interface asks for roles (`text`, `accent`, `dialog`, `ink`…) and never for hex values.
- **Type** (`type.ts`): named text styles, measuring, wrapping and glyph coverage.
- **Layout** (`layout.ts`): an 8px grid and the NES title-safe area. Every string the player reads stays inside it.
- **UI kit** (`src/game/ui/`): panel, menu, dialog, and button prompts that follow the device in use.
- **Art registry** (`src/game/art/registry.ts`): every sprite, with every palette it is drawn in. The palette, colour-blind and readability checks read it.
- **Readability** (`readability.ts`): text against its surfaces, gameplay sprites against each night, and backdrops kept quieter than gameplay.
- **Visual regression** (`src/capture.ts`, `test/visual/`): a deterministic capture mode and 21 golden screenshots, compared pixel for pixel.

![The design framework in the game: squad panel, options with prompts, story footer, the Count in the darker mansion, pause, credits](docs/screenshots/design-framework.png)

Captures: [style guide](docs/screenshots/styleguide.png), [art registry](docs/screenshots/styleguide-art.png).

## Knowledge as progression

Every boss has a weakness, but it only does damage once that monster's page of the **Monster Manual** has been found. Pages hide behind vents and cracked walls; field-note pages live in secret rooms. Read the manual from the pause menu.

## Scripts

| Command | What |
|---|---|
| `npm test` | Vitest: engine, squad rules, boss machine, save migration, palette constraint, level gating |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run check:palette` | every sprite ≤ 4 colours from the NES master palette (#37) |
| `npm run check:colorblind` | gameplay, portrait and icon palettes stay distinguishable under protanopia / deuteranopia / tritanopia (#47, #63) |
| `npm run check:readability` | text contrast, gameplay sprites against each night, quiet backdrops (#64) |
| `npm run test:visual` | builds, then compares 21 golden screenshots pixel for pixel; also checks safe area, glyphs, registered palettes and the style guide (#66). `-- --update` rewrites the goldens |
| `npm run styleguide:shot` | renders the style guide to `docs/screenshots/styleguide*.png` (#65) |
| `npm run export:levels` | string-row level sources → Tiled JSON in `src/game/levels/json` (CI checks it is up to date) |
| `npm run manual:pdf` | builds `docs/manual.pdf`, the retro manual matching the in-game bestiary |
| `npm run build` | production web build in `dist/` |
| `npm run tauri build` | desktop build (needs Rust and `@tauri-apps/cli`; see `src-tauri/`) |

## Releasing

- **Web:** every push to `main` deploys `dist/` to GitHub Pages (`.github/workflows/pages.yml`). One-time setup: *Settings → Pages → Source: GitHub Actions*.
- **Desktop and itch.io:** push a version tag, e.g. `git tag v1.1.0 && git push origin v1.1.0`. `.github/workflows/release.yml` sets the version, builds Windows (MSI, setup .exe), macOS (DMG) and Linux (deb, rpm, AppImage) apps with Tauri, and publishes a GitHub release. The release notes list the issues closed since the previous tag, grouped by milestone (`scripts/release-notes.ts`). Pushes that touch `src-tauri/` run the same builds without releasing.
- **itch.io:** add a `BUTLER_API_KEY` repository secret (an itch.io API key) and an `ITCH_TARGET` variable (`user/game`). The release then pushes the web build to the `html5` channel and the desktop builds to `windows`, `mac` and `linux`. Without them that step is skipped with a warning.
- **Icons:** `npm run icons` redraws the app icons from the squad portraits (`scripts/make-icons.ts`) for the web app and Tauri.

## Layout

```
src/engine/   loop, input, tilemap, physics, sprites, camera, render, audio, save, particles, gif, font, clock, random
src/game/     squad, player, projectiles, objects, enemies/, bosses/, manual, hud, music, scenes/, art/, levels/
src/game/design/  tokens, type, layout, vision, readability
src/game/ui/  panel, menu, dialog, prompt
src/capture.ts, src/styleguide.ts   capture mode for visual tests; the style guide page
scripts/      palette-check, colorblind-check, readability-check, styleguide-shot, export-levels, manual-pdf
test/         vitest suites; visual/ golden screenshots and their runner
docs/         design docs per night, playtest script, itch page copy, blog series outline, manual.pdf
src-tauri/    desktop shell
```

## Docs

- [Art bible](docs/design/art-bible.md): the NES rules, colour, type, layout, the UI kit, drawing and registering sprites, and the checks
- [Level design docs](docs/design/README.md) — beats, gimmick and required kids per night
- [Playtest script + telemetry](docs/playtest.md)
- [itch.io page copy](docs/itch.md)
- [Blog series outline + trailer GIF shot list](docs/blog/series.md)
