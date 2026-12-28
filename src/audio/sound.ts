import { hit, room, tone, type Hit, type Voice } from './tones';

const real = () => performance.now() / 1000;
let since = 0;
let held = 0;

/** Seconds on the page's own clock, which stands still while it is held. */
export const now = () => (since || real()) - held;

function holdClock(paused: boolean) {
  if (paused) since ||= real();
  else if (since) {
    held += real() - since;
    since = 0;
  }
}

/** Notes are rendered every three semitones and tuned from there. */
const APART = 3;

/** The one place that makes sound. Silent until `enable` is called. */
export class Sound {
  on = false;
  private ctx?: BaseAudioContext;
  private live?: AudioContext;
  private out!: GainNode;
  private wet!: GainNode;
  private readonly buffers = new Map<string, AudioBuffer>();
  /** Audio time minus page time, smoothed: the audio clock moves in jumps. */
  private lag = 0;
  private known = false;

  /** Must first be called from a click or a key. */
  enable() {
    // Some browsers are set to do without it; the page then stays silent.
    if (typeof AudioContext === 'undefined') return;
    this.on = true;
    if (!this.live) {
      this.live = new AudioContext({ latencyHint: 'interactive' });
      this.attach(this.live);
    }
    this.known = false;
    void this.live.resume();
    this.out.gain.cancelScheduledValues(0);
    this.out.gain.setTargetAtTime(1, this.live.currentTime, 0.04);
  }

  disable() {
    this.on = false;
    if (!this.live) return;
    this.out.gain.setTargetAtTime(0, this.live.currentTime, 0.05);
    setTimeout(() => {
      if (!this.on) void this.live!.suspend();
    }, 400);
  }

  /** Phones stop the sound for a call or another app; only a touch may bring it back. */
  wake() {
    if (this.on && this.live && this.live.state !== 'running') void this.live.resume();
  }

  /** Stop time while the page is out of sight. */
  hold(paused: boolean) {
    holdClock(paused);
    if (!this.live || !this.on) return;
    this.known = false;
    void (paused ? this.live.suspend() : this.live.resume());
  }

  /** Build the mixer in a context; an offline one works as well. */
  attach(ctx: BaseAudioContext) {
    this.ctx = ctx;
    this.buffers.clear();
    const press = ctx.createDynamicsCompressor();
    press.threshold.value = -16;
    press.knee.value = 20;
    press.ratio.value = 3;
    press.attack.value = 0.006;
    press.release.value = 0.18;
    const last = ctx.createGain();
    last.gain.value = 0.6;
    press.connect(last).connect(ctx.destination);
    this.out = ctx.createGain();
    this.out.connect(press);
    this.wet = ctx.createGain();
    this.wet.gain.value = 0.9;
    const space = ctx.createConvolver();
    space.normalize = false;
    const length = 2.3;
    const ir = ctx.createBuffer(2, Math.ceil(length * ctx.sampleRate), ctx.sampleRate);
    ir.copyToChannel(room(ctx.sampleRate, length, 31) as Float32Array<ArrayBuffer>, 0);
    ir.copyToChannel(room(ctx.sampleRate, length, 77) as Float32Array<ArrayBuffer>, 1);
    space.buffer = ir;
    this.wet.connect(space).connect(this.out);
  }

  /** Render a set of notes ahead of time, a few per frame. */
  async warm(voices: [Voice, from: number, to: number][]) {
    for (const [voice, from, to] of voices) {
      for (let m = Math.round(from / APART) * APART; m <= to + 1; m += APART) {
        if (!this.ctx) return;
        this.buffer(voice, m);
        await new Promise((r) => setTimeout(r));
      }
    }
  }

  private buffer(voice: Voice | Hit, midi?: number): AudioBuffer {
    const key = midi === undefined ? voice : `${voice}${midi}`;
    let b = this.buffers.get(key);
    if (!b) {
      const rate = this.ctx!.sampleRate;
      const data = midi === undefined ? hit(voice as Hit, rate) : tone(voice as Voice, midi, rate);
      b = this.ctx!.createBuffer(1, data.length, rate);
      b.copyToChannel(data as Float32Array<ArrayBuffer>, 0);
      this.buffers.set(key, b);
    }
    return b;
  }

  /** The audio time of a moment on the page's clock; 0 means at once. */
  private when(at: number): number {
    const ctx = this.ctx!;
    if (!at) return ctx.currentTime;
    if (ctx !== this.live) return at;
    const lag = ctx.currentTime - now();
    if (!this.known || Math.abs(lag - this.lag) > 0.08) {
      this.lag = lag;
      this.known = ctx.state === 'running';
    } else this.lag += (lag - this.lag) * 0.03;
    return Math.max(ctx.currentTime, at + this.lag + 0.012);
  }

  private send(b: AudioBuffer, rate: number, at: number, gain: number, pan: number, wet: number, fade?: number) {
    const ctx = this.ctx!;
    const t = this.when(at);
    const src = ctx.createBufferSource();
    src.buffer = b;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    if (fade) g.gain.setTargetAtTime(0, t + fade, 0.09);
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    src.connect(g).connect(p);
    p.connect(this.out);
    if (wet > 0) {
      const w = ctx.createGain();
      w.gain.value = wet;
      p.connect(w).connect(this.wet);
    }
    src.start(t);
    if (fade) src.stop(t + fade + 0.6);
  }

  /** `at` is a time on the page's clock, or 0 for now. */
  play(voice: Voice, midi: number, at: number, gain: number, pan = 0, wet = 0.25, fade?: number) {
    if (!this.on || !this.ctx) return;
    const base = Math.round(midi / APART) * APART;
    this.send(this.buffer(voice, base), 2 ** ((midi - base) / 12), at, gain, pan, wet, fade);
  }

  hit(name: Hit, at: number, gain: number, pan = 0, wet = 0.08, rate = 1) {
    if (!this.on || !this.ctx) return;
    this.send(this.buffer(name), rate, at, gain, pan, wet);
  }

  /** A held chord, very soft, that opens and closes. */
  pad(midis: readonly number[], at: number, length: number, gain: number) {
    if (!this.on || !this.ctx) return;
    const ctx = this.ctx;
    const t = this.when(at);
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(gain, t + length * 0.35);
    env.gain.setValueAtTime(gain, t + length * 0.8);
    env.gain.linearRampToValueAtTime(0, t + length * 1.25);
    const dull = ctx.createBiquadFilter();
    dull.type = 'lowpass';
    dull.frequency.setValueAtTime(420, t);
    dull.frequency.linearRampToValueAtTime(1150, t + length * 0.5);
    dull.frequency.linearRampToValueAtTime(420, t + length * 1.25);
    dull.connect(env).connect(this.out);
    env.connect(this.wet);
    midis.forEach((m, i) => {
      for (const [cents, type] of [[-5, 'triangle'], [6, 'sine']] as const) {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.value = 440 * 2 ** ((m - 69) / 12);
        o.detune.value = cents + i;
        o.connect(dull);
        o.start(t);
        o.stop(t + length * 1.3);
      }
    });
  }
}
