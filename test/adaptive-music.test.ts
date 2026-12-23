import { describe, expect, it } from 'vitest';
import { CHANNELS, SFX, STINGERS, Sequencer, arrange, bpmAt, maxIntensity, parsePattern, patternLength, stingerLength, type Song } from '../src/engine/audio';
import { DRIVE, SONGS } from '../src/game/music';
import { FINALE_RUSH, NEAR_ARENA, musicIntensity } from '../src/game/adaptive';
import { KID_ORDER } from '../src/game/squad';
import { NIGHTS } from '../src/game/levels/nights';
import { CHAPTERS } from '../src/game/story';
import { audio } from '../src/engine/audio';
import { setupWorld } from './helpers/world';

/** Run a sequencer for n steps, recording when each starts and what it played. */
function run(seq: Sequencer, n: number, onStep?: (i: number) => void) {
  let t = 0;
  const out: { t: number; dur: number; notes: ReturnType<Sequencer['next']>['notes']; pattern: number; step: number; intensity: number }[] = [];
  for (let i = 0; i < n; i++) {
    onStep?.(i);
    const pattern = seq.patternIndex;
    const step = seq.stepPos;
    const { notes, dur } = seq.next();
    out.push({ t, dur, notes, pattern, step, intensity: seq.intensity });
    t += dur;
  }
  return out;
}

describe('adaptive music (#81)', () => {
  it('every night song gains the driving drums at intensity 1, and only then', () => {
    for (const n of NIGHTS) {
      const song = SONGS[n.song];
      expect(maxIntensity(song), n.song).toBe(1);
      for (let i = 0; i < song.patterns.length; i++) {
        expect(arrange(song, i, 0)).toEqual(song.patterns[i]);
        const up = arrange(song, i, 1);
        expect(up.noise).toBe(DRIVE);
        // the tune itself is untouched
        expect(up.pulse1).toBe(song.patterns[i].pulse1);
        expect(up.tri).toBe(song.patterns[i].tri);
      }
    }
  });

  it('the boss song shifts up a gear at each phase: a new part, then double-time drums, faster each time', () => {
    const boss = SONGS.boss;
    expect(maxIntensity(boss)).toBe(2);
    expect(bpmAt(boss, 0)).toBe(boss.bpm);
    expect(bpmAt(boss, 1)).toBeGreaterThan(bpmAt(boss, 0));
    expect(bpmAt(boss, 2)).toBeGreaterThan(bpmAt(boss, 1));
    for (let i = 0; i < boss.patterns.length; i++) {
      const [a, b, c] = [0, 1, 2].map((k) => arrange(boss, i, k));
      expect(b.pulse2).not.toBe(a.pulse2);
      expect(c.pulse2).toBe(b.pulse2); // layers stack
      expect(c.noise).not.toBe(b.noise);
    }
    // each pattern gets its own counter-line, in its own key
    expect(arrange(boss, 0, 1).pulse2).not.toBe(arrange(boss, 1, 1).pulse2);
  });

  it('the finale speeds up and drives in its last 30 seconds', () => {
    const f = SONGS.finale;
    expect(bpmAt(f, 1) / bpmAt(f, 0)).toBeCloseTo(1.2, 5);
    expect(arrange(f, 0, 1).noise).not.toBe(f.patterns[0].noise);
  });

  it('layered patterns are still whole bars', () => {
    for (const song of Object.values(SONGS))
      for (let k = 0; k <= maxIntensity(song); k++)
        for (let i = 0; i < song.patterns.length; i++) {
          const p = arrange(song, i, k);
          expect(patternLength(p), `${song.name} ${i} @${k}`).toBe(16);
          for (const c of CHANNELS) if (p[c]) expect(() => parsePattern(p[c], 16)).not.toThrow();
        }
  });

  it('the sequencer plays the layered pattern at each intensity', () => {
    const seq = new Sequencer(SONGS.night1);
    const calm = run(seq, 16);
    expect(calm.every((s) => s.intensity === 0)).toBe(true);
    // the calm first bar of night1 has a hat (N7) on step 0; the driving one a kick (N2)
    expect(calm[0].notes.find((n) => n.channel === 'noise')!.hz).toBe(7);
    seq.setIntensity(1);
    const driving = run(seq, 16);
    expect(driving.every((s) => s.intensity === 1)).toBe(true);
    const noise = driving.map((s) => s.notes.find((n) => n.channel === 'noise')?.hz ?? null);
    expect(noise).toEqual(parsePattern(DRIVE, 16).map((s) => s.hz));
  });

  it('there are no gaps: steps follow on exactly, round the loop and through every change of layer and tempo', () => {
    const song = SONGS.boss;
    const seq = new Sequencer(song);
    const total = song.order.length * 16 * 6;
    const steps = run(seq, total, (i) => {
      if (i === 21) seq.setIntensity(1); // mid-bar: waits for the beat
      if (i === 70) seq.setIntensity(2);
      if (i === 133) seq.setIntensity(0);
    });
    for (let i = 1; i < steps.length; i++) expect(steps[i].t).toBeCloseTo(steps[i - 1].t + steps[i - 1].dur, 9);
    // the position never jumps: it walks through the order, a step at a time
    for (let i = 1; i < steps.length; i++) {
      const [a, b] = [steps[i - 1], steps[i]];
      if (a.step === 15) expect(b.step).toBe(0);
      else {
        expect(b.step).toBe(a.step + 1);
        expect(b.pattern).toBe(a.pattern);
      }
    }
    // changes land on the next beat, not mid-beat
    expect(steps[21].intensity).toBe(0);
    expect(steps.findIndex((s) => s.intensity === 1)).toBe(24);
    expect(steps.findIndex((s) => s.intensity === 2)).toBe(72);
    expect(steps.findIndex((s, i) => i > 72 && s.intensity === 0)).toBe(136);
    // and the tempo follows the intensity
    expect(steps[24].dur).toBeCloseTo(60 / bpmAt(song, 1) / 4, 9);
    expect(steps[72].dur).toBeLessThan(steps[24].dur);
  });

  it('intensity is clamped to what the song has', () => {
    const plain: Song = { name: 'p', bpm: 120, patterns: [{ pulse1: 'C4' }], order: [0] };
    const seq = new Sequencer(plain);
    seq.setIntensity(3);
    run(seq, 4);
    expect(seq.intensity).toBe(0);
  });

  it('what the game asks for: boss phase, the finale rush, near the arena or low on hearts', () => {
    expect(musicIntensity({ hp: 6, maxHp: 6 })).toBe(0);
    expect(musicIntensity({ hp: 6, maxHp: 6, toArena: NEAR_ARENA + 1 })).toBe(0);
    expect(musicIntensity({ hp: 6, maxHp: 6, toArena: NEAR_ARENA })).toBe(1);
    expect(musicIntensity({ hp: 2, maxHp: 6 })).toBe(1);
    expect(musicIntensity({ hp: 6, maxHp: 6, bossPhase: 0 })).toBe(0);
    expect(musicIntensity({ hp: 1, maxHp: 6, bossPhase: 2 })).toBe(2);
    expect(musicIntensity({ hp: 6, maxHp: 6, timer: FINALE_RUSH + 1 })).toBe(0);
    expect(musicIntensity({ hp: 6, maxHp: 6, timer: FINALE_RUSH })).toBe(1);
  });
});

describe('stingers and voices (#81)', () => {
  it('a stinger for a page, a lamp, a night cleared and an upgrade; short, and on real channels', () => {
    for (const id of ['page', 'checkpoint', 'clear', 'upgrade']) {
      const s = STINGERS[id];
      expect(s, id).toBeDefined();
      expect(stingerLength(s)).toBeGreaterThan(0.2);
      expect(stingerLength(s)).toBeLessThan(2);
      for (const c of Object.keys(s.pattern)) expect(CHANNELS).toContain(c);
      // a stinger replaces the old effect of the same name
      expect(SFX[id]).toBeUndefined();
    }
  });

  it('upgrade story panels play the upgrade stinger', () => {
    const panels = Object.values(CHAPTERS).flatMap((c) => c.panels);
    expect(panels.filter((p) => p.sound === 'upgrade').length).toBe(4);
  });

  it('each kid has a voice of their own, on swap and on hurt', () => {
    const sig = (k: string) => JSON.stringify(SFX[k]);
    for (const kind of ['swap', 'hurt']) {
      const voices = KID_ORDER.map((id) => `${kind}:${id}`);
      for (const v of voices) expect(SFX[v], v).toBeDefined();
      expect(new Set(voices.map(sig)).size).toBe(KID_ORDER.length);
      for (const v of voices) expect(SFX[v].duration).toBeLessThan(0.4);
    }
  });

  it('they play on their events: a lamp, a page, a swap and a hurt', () => {
    const E = '................................';
    const heard: string[] = [];
    const before = audio.onPlay;
    audio.onPlay = (n) => heard.push(n);
    try {
      const { world, player, tick } = setupWorld([...Array(12).fill(E), '...P....L....M..................', '################################', '################################']);
      tick(['right'], 120);
      expect(heard).toContain('checkpoint');
      expect(heard).toContain('page');
      heard.length = 0;
      player.swapToKid(world, 'big');
      expect(heard).toContain('swap:big');
      player.invuln = 0;
      player.hurt(world, player.x + 20);
      expect(heard).toContain('hurt:big');
    } finally {
      audio.onPlay = before;
    }
  });
});
