/**
 * Chiptune engine (#41) + SFX (#42) on Web Audio.
 *
 * Four channels like the NES APU: pulse1, pulse2, triangle, noise. A song is a
 * list of patterns; each pattern has one note string per channel. Notes are
 * space-separated tokens at 16th-note resolution: `C4`, `A#3`, `--` (rest),
 * `==` (hold). Sequencing uses look-ahead scheduling so timing is sample-accurate.
 *
 * SFX are generated on the same four channel types with a *channel budget*:
 * each effect declares which channel it uses and, while it plays, the music on
 * that channel ducks so effects never clash with the tune.
 *
 * Adaptive music (#81): a song can carry layers, extra channels laid over its
 * patterns from a given intensity up, and a tempo per intensity. The game sets
 * the intensity; the sequencer picks it up on the next beat, never restarting
 * the song, so nothing drops out at a change. Stingers are short jingles that
 * duck the music the same way effects do.
 */
export type Channel = 'pulse1' | 'pulse2' | 'tri' | 'noise';
export const CHANNELS: Channel[] = ['pulse1', 'pulse2', 'tri', 'noise'];

export interface Pattern {
  pulse1?: string;
  pulse2?: string;
  tri?: string;
  noise?: string;
}
export interface Song {
  name: string;
  bpm: number;
  patterns: Pattern[];
  order: number[];
  /** Pulse duty per channel (0.125, 0.25, 0.5). */
  duty?: { pulse1?: number; pulse2?: number };
  /** Adaptive layers (#81), laid over the base from intensity `at` up. */
  layers?: Layer[];
  /** Tempo multiplier per intensity (#81); missing entries keep the last one. */
  tempo?: number[];
}
/** Channels laid over a song's patterns: one pattern for all of them, or one per pattern index. */
export interface Layer {
  at: number;
  over: Pattern | Pattern[];
}

/** The highest intensity a song does anything different at. */
export function maxIntensity(song: Song): number {
  return Math.max(0, ...(song.layers ?? []).map((l) => l.at), (song.tempo?.length ?? 1) - 1);
}

/** The pattern actually played for pattern `index` at an intensity: the base with every layer at or below it on top (#81). */
export function arrange(song: Song, index: number, intensity: number): Pattern {
  const out: Pattern = { ...song.patterns[index] };
  for (const l of song.layers ?? []) {
    if (l.at > intensity) continue;
    const over = Array.isArray(l.over) ? l.over[index % l.over.length] : l.over;
    for (const c of CHANNELS) if (over[c]) out[c] = over[c];
  }
  return out;
}

/** Tempo at an intensity. */
export function bpmAt(song: Song, intensity: number): number {
  const t = song.tempo;
  return song.bpm * (t?.length ? t[Math.min(intensity, t.length - 1)] : 1);
}

/** One note to play: on a channel, at a pitch (or noise band), for `len` steps. */
export interface Note {
  channel: Channel;
  hz: number;
  len: number;
}

/**
 * The tracker's position and choices, without any audio (#81), so it can be
 * tested: `next()` returns the notes that start on this step and how long the
 * step lasts, then moves on. Intensity changes wait for the next beat (every
 * four steps), and the position carries on through them and round the loop.
 */
export class Sequencer {
  orderPos = 0;
  stepPos = 0;
  intensity = 0;
  private wanted = 0;
  private cache = new Map<string, Step[]>();
  constructor(readonly song: Song) {}

  setIntensity(n: number): void {
    this.wanted = Math.max(0, Math.min(maxIntensity(this.song), Math.floor(n)));
  }
  get pending(): number {
    return this.wanted;
  }
  /** Seconds per 16th at the current intensity. */
  get stepDur(): number {
    return 60 / bpmAt(this.song, this.intensity) / 4;
  }
  get patternIndex(): number {
    return this.song.order[this.orderPos % this.song.order.length];
  }

  private steps(index: number, c: Channel, len: number): Step[] {
    const key = `${index}:${this.intensity}:${c}`;
    let s = this.cache.get(key);
    if (!s) this.cache.set(key, (s = parsePattern(arrange(this.song, index, this.intensity)[c], len)));
    return s;
  }

  next(): { notes: Note[]; dur: number } {
    if (this.stepPos % 4 === 0) this.intensity = this.wanted;
    const index = this.patternIndex;
    const pat = arrange(this.song, index, this.intensity);
    const len = patternLength(pat);
    const notes: Note[] = [];
    for (const c of CHANNELS) {
      let acc = 0;
      for (const s of this.steps(index, c, len)) {
        if (acc === this.stepPos) {
          if (s.hz !== null) notes.push({ channel: c, hz: s.hz, len: s.len });
          break;
        }
        acc += s.len;
        if (acc > this.stepPos) break;
      }
    }
    const dur = this.stepDur;
    this.stepPos++;
    if (this.stepPos >= len) {
      this.stepPos = 0;
      this.orderPos = (this.orderPos + 1) % this.song.order.length;
    }
    return { notes, dur };
  }
}

const NOTE_INDEX: Record<string, number> = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };

export function noteToHz(token: string): number {
  const m = /^([A-G]#?)(\d)$/.exec(token);
  if (!m) throw new Error(`Bad note ${token}`);
  const semis = NOTE_INDEX[m[1]] + (parseInt(m[2], 10) - 4) * 12 - 9; // A4 = 0
  return 440 * Math.pow(2, semis / 12);
}

export interface Step {
  hz: number | null;
  /** duration in 16th steps */
  len: number;
}

/** Parse a note string into steps (pure, tested). */
export function parsePattern(src: string | undefined, length = 16): Step[] {
  const out: Step[] = [];
  const tokens = (src ?? '').trim().split(/\s+/).filter(Boolean);
  for (let i = 0; i < length; i++) {
    const t = tokens[i] ?? '--';
    if (t === '==') {
      if (out.length) out[out.length - 1].len++;
      else out.push({ hz: null, len: 1 });
      continue;
    }
    if (t === '--') {
      out.push({ hz: null, len: 1 });
      continue;
    }
    // noise uses 'N1'..'N9' for pitch bands
    if (/^N\d$/.test(t)) {
      out.push({ hz: parseInt(t[1], 10), len: 1 });
      continue;
    }
    out.push({ hz: noteToHz(t), len: 1 });
  }
  return out;
}

/** Steps in a pattern: its longest channel, and at least `min` (16 for songs, a bar). */
export function patternLength(p: Pattern, min = 16): number {
  let n = min;
  for (const c of CHANNELS) {
    const s = p[c];
    if (s) n = Math.max(n, s.trim().split(/\s+/).filter(Boolean).length);
  }
  return n;
}

export interface SfxDef {
  channel: Channel;
  /** Frequency envelope: [startHz, endHz]; for noise, band 1..9. */
  freq: [number, number];
  duration: number;
  volume?: number;
  /** 'exp' slides frequency exponentially, 'step' arpeggiates through freq list. */
  slide?: 'lin' | 'exp';
  arp?: number[];
  duty?: number;
}

export const SFX: Record<string, SfxDef> = {
  jump: { channel: 'pulse1', freq: [220, 660], duration: 0.12, slide: 'exp', duty: 0.25 },
  land: { channel: 'noise', freq: [3, 1], duration: 0.06, volume: 0.35 },
  hit: { channel: 'noise', freq: [6, 2], duration: 0.12, volume: 0.6 },
  hurt: { channel: 'pulse2', freq: [440, 110], duration: 0.3, slide: 'exp', duty: 0.125 },
  swap: { channel: 'pulse2', freq: [330, 330], duration: 0.18, arp: [0, 4, 7, 12], duty: 0.5 },
  pickup: { channel: 'pulse1', freq: [880, 880], duration: 0.22, arp: [0, 7, 12, 19], duty: 0.25 },
  shoot: { channel: 'pulse2', freq: [900, 300], duration: 0.08, slide: 'exp', duty: 0.125 },
  charge: { channel: 'pulse2', freq: [200, 1200], duration: 0.5, slide: 'exp', duty: 0.125, volume: 0.3 },
  bomb: { channel: 'noise', freq: [9, 1], duration: 0.4, volume: 0.7 },
  lob: { channel: 'tri', freq: [300, 600], duration: 0.15, slide: 'lin' },
  break: { channel: 'noise', freq: [5, 1], duration: 0.25, volume: 0.6 },
  push: { channel: 'tri', freq: [80, 60], duration: 0.1, volume: 0.4 },
  roar: { channel: 'tri', freq: [160, 40], duration: 0.7, slide: 'exp', volume: 0.9 },
  howl: { channel: 'pulse1', freq: [300, 900], duration: 0.9, slide: 'exp', duty: 0.5, volume: 0.7 },
  bossHit: { channel: 'noise', freq: [8, 3], duration: 0.2, volume: 0.8 },
  bossDie: { channel: 'tri', freq: [400, 30], duration: 1.4, slide: 'exp', volume: 1 },
  stun: { channel: 'pulse2', freq: [660, 660], duration: 0.3, arp: [0, -2, 0, -2, 0, -2], duty: 0.25 },
  menu: { channel: 'pulse1', freq: [660, 660], duration: 0.05, duty: 0.25, volume: 0.5 },
  confirm: { channel: 'pulse1', freq: [660, 660], duration: 0.2, arp: [0, 5, 12], duty: 0.25 },
  tick: { channel: 'noise', freq: [2, 2], duration: 0.03, volume: 0.4 },
  splash: { channel: 'noise', freq: [4, 7], duration: 0.3, volume: 0.5 },
  die: { channel: 'pulse1', freq: [660, 55], duration: 1.0, slide: 'exp', duty: 0.5 },
  portal: { channel: 'tri', freq: [60, 600], duration: 1.5, slide: 'exp', volume: 0.8 },
  thunder: { channel: 'noise', freq: [3, 1], duration: 1.6, volume: 0.9 },
  gust: { channel: 'noise', freq: [8, 2], duration: 0.6, slide: 'exp', volume: 0.6 },
  caw: { channel: 'pulse1', freq: [760, 420], duration: 0.16, slide: 'exp', duty: 0.25, volume: 0.5 },
  // upgrades (#74)
  pound: { channel: 'noise', freq: [2, 1], duration: 0.35, volume: 0.9 },
  flutter: { channel: 'noise', freq: [10, 6], duration: 0.5, volume: 0.45 },
  latch: { channel: 'pulse2', freq: [220, 220], duration: 0.25, arp: [0, 12, 7], duty: 0.25 },
  keepsake: { channel: 'pulse1', freq: [523, 523], duration: 0.7, arp: [0, 7, 12, 16, 19, 24], duty: 0.5 },
  // a voice for each kid (#81): a short blip on swap, a lower yelp when hurt
  'swap:sling': { channel: 'pulse2', freq: [660, 660], duration: 0.16, arp: [0, 7, 12], duty: 0.125 },
  'swap:garlic': { channel: 'pulse2', freq: [392, 392], duration: 0.2, arp: [0, 3, 7, 3], duty: 0.5 },
  'swap:big': { channel: 'tri', freq: [131, 131], duration: 0.2, arp: [0, 0, 7], volume: 1 },
  'swap:little': { channel: 'pulse2', freq: [988, 988], duration: 0.14, arp: [0, 12, 0, 12], duty: 0.25 },
  'hurt:sling': { channel: 'pulse2', freq: [880, 220], duration: 0.28, slide: 'exp', duty: 0.125 },
  'hurt:garlic': { channel: 'pulse2', freq: [520, 160], duration: 0.3, slide: 'exp', duty: 0.5 },
  'hurt:big': { channel: 'tri', freq: [220, 70], duration: 0.32, slide: 'exp', volume: 1 },
  'hurt:little': { channel: 'pulse2', freq: [1320, 330], duration: 0.24, slide: 'exp', duty: 0.25 },
};

/** A short jingle (#81): its own little pattern at its own tempo, played once over the music, which ducks under it. */
export interface Stinger {
  bpm: number;
  pattern: Pattern;
  duty?: number;
}
export const STINGERS: Record<string, Stinger> = {
  // a manual page found: a rising, bright fanfare
  page: { bpm: 200, duty: 0.5, pattern: { pulse1: 'C5 E5 G5 C6 == == -- --', tri: 'C3 == G3 == C4 == == --' } },
  // a lamp lit: two warm chimes
  checkpoint: { bpm: 180, duty: 0.25, pattern: { pulse1: 'G4 == D5 == G5 == == --', tri: 'G2 == == == D3 == == --' } },
  // a night cleared: the full four-channel flourish
  clear: { bpm: 170, duty: 0.5, pattern: { pulse1: 'G4 C5 E5 G5 == E5 G5 == C6 == == == -- -- -- --', pulse2: 'E4 G4 C5 E5 == C5 E5 == G5 == == == -- -- -- --', tri: 'C3 == == == G2 == == == C3 == == == -- -- -- --', noise: 'N2 -- -- -- N6 -- -- -- N2 N6 N6 -- -- -- -- --' } },
  // an upgrade earned: up, and up again
  upgrade: { bpm: 190, duty: 0.25, pattern: { pulse1: 'A4 C#5 E5 A5 == B4 D#5 F#5 B5 == == == -- --', tri: 'A2 == == == == B2 == == == == == == -- --' } },
};

/** How long a stinger lasts, in seconds. */
export function stingerLength(s: Stinger): number {
  return (patternLength(s.pattern, 1) * 60) / s.bpm / 4;
}

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private chanGain: Record<Channel, GainNode> | null = null;
  private duckUntil: Record<Channel, number> = { pulse1: 0, pulse2: 0, tri: 0, noise: 0 };
  private noiseBuf: AudioBuffer | null = null;
  private song: Song | null = null;
  private seq: Sequencer | null = null;
  private nextStepTime = 0;
  private timer = 0;
  musicVolume = 0.6;
  sfxVolume = 0.8;
  muted = false;

  /** Must be called from a user gesture. */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.connect(this.ctx.destination);
    this.musicGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.musicGain.connect(this.master);
    this.sfxGain.connect(this.master);
    this.chanGain = { pulse1: this.ctx.createGain(), pulse2: this.ctx.createGain(), tri: this.ctx.createGain(), noise: this.ctx.createGain() };
    for (const c of CHANNELS) this.chanGain[c].connect(this.musicGain);
    const len = this.ctx.sampleRate * 2;
    this.noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    // NES-style 15-bit LFSR noise
    let lfsr = 1;
    for (let i = 0; i < len; i++) {
      const bit = (lfsr ^ (lfsr >> 1)) & 1;
      lfsr = (lfsr >> 1) | (bit << 14);
      d[i] = lfsr & 1 ? 1 : -1;
    }
    this.applyVolumes();
    if (this.song) this.startSequencer();
  }

  applyVolumes(): void {
    if (!this.musicGain || !this.sfxGain || !this.master) return;
    this.master.gain.value = this.muted ? 0 : 1;
    this.musicGain.gain.value = this.musicVolume * 0.25;
    this.sfxGain.gain.value = this.sfxVolume * 0.3;
  }

  playSong(song: Song | null): void {
    if (this.song?.name === song?.name) return;
    this.song = song;
    this.seq = song ? new Sequencer(song) : null;
    if (this.ctx) {
      this.stopSequencer();
      if (song) this.startSequencer();
    }
  }

  get currentSong(): string | null {
    return this.song?.name ?? null;
  }

  /** How hard the music is pushing (#81): 0 calm, then each layer and tempo step. Takes effect on the next beat. */
  setIntensity(n: number): void {
    this.seq?.setIntensity(n);
  }
  get intensity(): number {
    return this.seq?.pending ?? 0;
  }

  private startSequencer(): void {
    if (!this.ctx) return;
    this.nextStepTime = this.ctx.currentTime + 0.05;
    this.schedule();
    this.timer = window.setInterval(() => this.schedule(), 40);
  }
  private stopSequencer(): void {
    if (this.timer) window.clearInterval(this.timer);
    this.timer = 0;
  }

  private schedule(): void {
    const ctx = this.ctx;
    const seq = this.seq;
    if (!ctx || !seq) return;
    const song = seq.song;
    while (this.nextStepTime < ctx.currentTime + 0.15) {
      const { notes, dur } = seq.next();
      for (const n of notes) this.voice(n.channel, n.hz, this.nextStepTime, n.len * dur * 0.95, song.duty?.[n.channel === 'pulse1' ? 'pulse1' : 'pulse2'] ?? 0.5, this.chanGain![n.channel]);
      this.nextStepTime += dur;
    }
  }

  /** Create a voice on a channel type. Pulse uses a PeriodicWave for the duty. */
  private voice(c: Channel, hz: number, t: number, dur: number, duty: number, dest: AudioNode, vol = 1, slideTo?: number, slide?: 'lin' | 'exp'): void {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    g.connect(dest);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.005);
    g.gain.setValueAtTime(vol, t + Math.max(0.006, dur - 0.02));
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    if (c === 'noise') {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      // band 1..9 maps to playback rate
      const band = Math.max(1, Math.min(9, hz));
      src.playbackRate.setValueAtTime(band / 9, t);
      if (slideTo !== undefined) src.playbackRate.linearRampToValueAtTime(Math.max(1, Math.min(9, slideTo)) / 9, t + dur);
      src.connect(g);
      src.start(t);
      src.stop(t + dur + 0.01);
      return;
    }
    const osc = ctx.createOscillator();
    if (c === 'tri') osc.type = 'triangle';
    else osc.setPeriodicWave(this.pulseWave(duty));
    osc.frequency.setValueAtTime(hz, t);
    if (slideTo !== undefined) {
      if (slide === 'exp') osc.frequency.exponentialRampToValueAtTime(Math.max(1, slideTo), t + dur);
      else osc.frequency.linearRampToValueAtTime(slideTo, t + dur);
    }
    osc.connect(g);
    osc.start(t);
    osc.stop(t + dur + 0.01);
  }

  private waves = new Map<number, PeriodicWave>();
  private pulseWave(duty: number): PeriodicWave {
    let w = this.waves.get(duty);
    if (w) return w;
    const n = 32;
    const real = new Float32Array(n);
    const imag = new Float32Array(n);
    for (let k = 1; k < n; k++) {
      // Fourier series of a pulse wave with the given duty
      real[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * duty);
      imag[k] = 0;
    }
    w = this.ctx!.createPeriodicWave(real, imag, { disableNormalization: false });
    this.waves.set(duty, w);
    return w;
  }

  /** Called for every sound effect requested, even when muted or locked (sound captions, #78). */
  onPlay: ((name: string) => void) | null = null;

  /** Duck a music channel for a while (the channel budget). */
  private duck(c: Channel, t: number, dur: number): void {
    const cg = this.chanGain![c].gain;
    cg.cancelScheduledValues(t);
    cg.setValueAtTime(0.15, t);
    cg.setValueAtTime(1, t + dur);
    this.duckUntil[c] = t + dur;
  }

  /** Play a stinger (#81): every channel it uses ducks for its length. */
  private stinger(s: Stinger): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + 0.01;
    const step = 60 / s.bpm / 4;
    const len = patternLength(s.pattern, 1);
    for (const c of CHANNELS) {
      if (!s.pattern[c]) continue;
      this.duck(c, t, len * step);
      let at = 0;
      for (const st of parsePattern(s.pattern[c], len)) {
        if (st.hz !== null) this.voice(c, st.hz, t + at * step, st.len * step * 0.95, s.duty ?? 0.5, this.sfxGain!, c === 'noise' ? 0.5 : 0.7);
        at += st.len;
      }
    }
  }

  play(name: keyof typeof SFX | string): void {
    this.onPlay?.(name);
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const sting = STINGERS[name];
    if (sting) return this.stinger(sting);
    const def = SFX[name as keyof typeof SFX];
    if (!def) return;
    const t = this.ctx.currentTime;
    const vol = def.volume ?? 0.8;
    // Channel budget: duck the music channel for the SFX duration.
    this.duck(def.channel, t, def.duration);
    if (def.arp) {
      const step = def.duration / def.arp.length;
      def.arp.forEach((semi, i) => {
        const hz = def.freq[0] * Math.pow(2, semi / 12);
        this.voice(def.channel, hz, t + i * step, step, def.duty ?? 0.5, this.sfxGain!, vol);
      });
      return;
    }
    this.voice(def.channel, def.freq[0], t, def.duration, def.duty ?? 0.5, this.sfxGain, vol, def.freq[1], def.slide ?? 'lin');
  }
}

/** Shared engine instance; scenes call `audio.play('jump')`. */
export const audio = new AudioEngine();
