import { describe, expect, it } from 'vitest';
import { DEFAULT_ASSIST, assistActive, migrate } from '../src/engine/save';
import { FixedLoop } from '../src/engine/loop';
import { Game, type Scene } from '../src/game/scenes/scene';
import { hudLayout } from '../src/game/hud';
import { Captions, CAPTION_TIME, SFX_CAPTIONS } from '../src/game/captions';
import { spawnBoss } from '../src/game/bosses';
import { promptWidth } from '../src/game/ui/prompt';
import { DEFAULT_BINDINGS } from '../src/engine/input';
import { SAFE } from '../src/game/design/layout';

describe('assist mode (#78)', () => {
  it('old saves get the default assist settings, partial ones are filled in', () => {
    expect(migrate({ version: 3, options: { musicVolume: 0.2 } }).options.assist).toEqual(DEFAULT_ASSIST);
    const m = migrate({ version: 3, options: { assist: { speed: 0.7 } } });
    expect(m.options.assist.speed).toBe(0.7);
    expect(m.options.assist.finaleTimer).toBe(90);
    expect(assistActive(DEFAULT_ASSIST)).toBe(false);
    expect(assistActive({ ...DEFAULT_ASSIST, captions: true })).toBe(false);
    expect(assistActive({ ...DEFAULT_ASSIST, extraHearts: true })).toBe(true);
  });

  it('game speed slows simulation time, not the step size', () => {
    let ticks = 0;
    let lastDt = 0;
    const loop = new FixedLoop({ update: (dt) => ((ticks += 1), (lastDt = dt)), render: () => {} });
    loop.timeScale = 0.5;
    for (let i = 0; i < 60; i++) loop.advance(1 / 60);
    expect(ticks).toBe(30);
    expect(lastDt).toBeCloseTo(1 / 60);
  });

  it('only gameplay scenes are slowed', () => {
    const save = { data: { options: { assist: { ...DEFAULT_ASSIST, speed: 0.7 } } } };
    const game = new Game({} as never, {} as never, save as never, null, null, DEFAULT_BINDINGS);
    const night: Scene = { slowable: true, update() {}, draw() {} };
    const pause: Scene = { overlay: true, update() {}, draw() {} };
    const hub: Scene = { update() {}, draw() {} };
    game.stack = [hub];
    expect(game.timeScale).toBe(1);
    game.stack = [night, pause];
    expect(game.timeScale).toBe(0.7);
  });

  it('eight hearts still clear the widest ability prompt', () => {
    const widest = Math.max(...['SHOOT', 'PUNCH', 'BOMB', 'JUMP'].map((l) => promptWidth({ device: 'keyboard', bindings: DEFAULT_BINDINGS }, 'action', l)));
    const right = SAFE.x + SAFE.w;
    for (const lives of [true, false]) {
      const l = hudLayout(8, lives);
      expect(l.end, `lives ${lives}`).toBeLessThanOrEqual(right - widest);
      for (let i = 1; i < 8; i++) expect(l.hearts[i] - l.hearts[i - 1]).toBeGreaterThanOrEqual(7);
    }
    // the normal six-heart HUD is unchanged
    expect(hudLayout(6, true)).toMatchObject({ silverIcon: 138, silverText: 148, lifeIcon: 168, lifeText: 177 });
  });

  it('captions show, refresh, stack up to three and expire', () => {
    const c = new Captions();
    c.sound('thunder');
    c.sound('jump');
    expect(c.active).toEqual([SFX_CAPTIONS.thunder]);
    c.update(CAPTION_TIME - 0.5);
    c.sound('thunder');
    c.update(1);
    expect(c.active).toEqual([SFX_CAPTIONS.thunder]);
    for (const t of ['A', 'B', 'C']) c.show(t);
    expect(c.active).toEqual(['A', 'B', 'C']);
    c.update(CAPTION_TIME);
    expect(c.active).toEqual([]);
    expect('tick' in SFX_CAPTIONS).toBe(false);
  });

  it('half boss hits halves HP but keeps at least one', () => {
    const b = spawnBoss('vampire', 0, 0)!;
    const full = b.machine.maxHp;
    b.scaleHp(0.5);
    expect(b.machine.maxHp).toBe(Math.ceil(full / 2));
    expect(b.machine.hp).toBe(b.machine.maxHp);
    b.scaleHp(0.01);
    expect(b.machine.maxHp).toBe(1);
  });
});
