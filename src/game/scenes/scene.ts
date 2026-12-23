/** Scene stack and shared context. */
import type { Renderer } from '../../engine/render';
import { InputState, boundCodes, type GamepadSource, type KeyboardSource, type TouchSource, type Bindings } from '../../engine/input';
import type { SaveStore } from '../../engine/save';
import { audio } from '../../engine/audio';
import type { PromptContext } from '../ui/prompt';
import { captions } from '../captions';

export interface Scene {
  /** Transparent scenes let the scene beneath draw first (pause menus). */
  overlay?: boolean;
  /** Gameplay that the assist game-speed option slows down (#78). */
  slowable?: boolean;
  /** False for scenes that aren't play time (the title, the attract demo): the slot's clock stops (#75). */
  playtime?: boolean;
  enter?(): void;
  exit?(): void;
  update(dt: number): void;
  draw(r: Renderer, alpha: number): void;
}

export class Game {
  stack: Scene[] = [];
  /** Seconds since the last input, for attract mode. */
  idle = 0;
  /** Player two's controls in co-op (#77). */
  input2 = new InputState();
  /** The sources co-op switches between (set by main; absent in tests and capture). */
  coopSources: { keys1: KeyboardSource; keys2: KeyboardSource; pad1: GamepadSource; pad2: GamepadSource } | null = null;
  constructor(
    public renderer: Renderer,
    public input: InputState,
    public save: SaveStore,
    public keyboard: KeyboardSource | null,
    public touch: TouchSource | null,
    public bindings: Bindings,
  ) {}

  /** What button prompts need: the device in use and the key bindings (#62). */
  get prompts(): PromptContext {
    return { device: this.input.device, bindings: this.bindings };
  }
  /**
   * How fast game time runs (#78): the assist speed while the lowest drawn
   * scene is a night, full speed for menus, story and the treehouse.
   */
  get timeScale(): number {
    let i = this.stack.length - 1;
    while (i > 0 && this.stack[i].overlay) i--;
    return this.stack[i]?.slowable ? this.save.data.options.assist.speed : 1;
  }
  get scene(): Scene | undefined {
    return this.stack[this.stack.length - 1];
  }
  push(s: Scene): void {
    this.stack.push(s);
    if (!s.overlay) this.renderer.fader.start(0.3);
    s.enter?.();
  }
  pop(): void {
    const s = this.stack.pop();
    s?.exit?.();
  }
  replace(s: Scene): void {
    while (this.stack.length) this.pop();
    this.push(s);
  }
  update(dt: number): void {
    captions.update(dt);
    this.input.tick();
    this.input2.tick();
    if (this.input.hadActivity) this.idle = 0;
    else this.idle += dt;
    if (this.stack.length && this.stack.every((s) => s.playtime !== false)) this.save.data.playtime += dt;
    this.scene?.update(dt);
  }
  draw(alpha: number): void {
    // find the lowest scene that must be drawn (first non-overlay from the top)
    let i = this.stack.length - 1;
    while (i > 0 && this.stack[i].overlay) i--;
    for (; i < this.stack.length; i++) this.stack[i].draw(this.renderer, alpha);
    if (this.save.data.options.assist.captions) captions.draw(this.renderer);
  }
  applyOptions(): void {
    const o = this.save.data.options;
    audio.musicVolume = o.musicVolume;
    audio.sfxVolume = o.sfxVolume;
    audio.applyVolumes();
    this.renderer.crt = o.crt;
    this.touch?.show(o.touchControls === 'on' || (o.touchControls === 'auto' && isTouch()));
    document.body.classList.toggle('reduced-flash', o.reducedFlash);
    this.applyCoop();
  }
  /**
   * Hand player two their controls (#77). On the keyboard they take the right
   * half and player one's keyboard ignores those keys; on a gamepad they take
   * the second pad and player one's gamepad ignores it.
   */
  applyCoop(): void {
    const c = this.coopSources;
    if (!c) return;
    const mode = this.save.data.options.coop;
    c.keys2.enabled = mode === 'keys';
    c.keys1.ignore = mode === 'keys' ? boundCodes(c.keys2.bindings) : new Set();
    c.pad2.enabled = mode === 'pad';
    c.pad1.skip = mode === 'pad' ? 1 : null;
  }
}

function isTouch(): boolean {
  return 'ontouchstart' in window || navigator.maxTouchPoints > 0;
}
