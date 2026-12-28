import type { Sound } from './sound';
import type { Hit } from './tones';

/** 96 beats a minute: 24 bars are exactly 60 seconds. */
const BEAT = 60 / 96;
const BAR = BEAT * 4;
export const STEP = BEAT / 4;
/** The grid pops fall on. */
export const FINE = BEAT / 8;

/** E flat major without its two sharp corners: nothing in it can clash. */
export const SCALE = [51, 53, 55, 58, 60, 63, 65, 67, 70, 72, 75, 77, 79, 82, 84, 87, 89, 91, 94, 96];

interface Chord {
  bass: number;
  keys: number[];
  /** Step in the bar and note, for the quiet tune on top. */
  tune: [step: number, midi: number][];
}

/** A♭maj9, B♭/A♭, Gm7, Cm7, A♭maj9, B♭13sus, E♭maj9, E♭6/9 */
const CHORDS: Chord[] = [
  { bass: 44, keys: [60, 63, 67, 70], tune: [[0, 79], [6, 77], [8, 75]] },
  { bass: 44, keys: [58, 62, 65, 70], tune: [[0, 74], [10, 77]] },
  { bass: 43, keys: [58, 62, 65, 70], tune: [[0, 77], [6, 74], [8, 70]] },
  { bass: 48, keys: [58, 63, 67, 70], tune: [[0, 75], [10, 79]] },
  { bass: 44, keys: [60, 63, 67, 72], tune: [[0, 84], [6, 82], [8, 79]] },
  { bass: 46, keys: [56, 60, 63, 67], tune: [[0, 77], [6, 75], [10, 77]] },
  { bass: 39, keys: [58, 62, 65, 67], tune: [[0, 79]] },
  { bass: 39, keys: [60, 65, 67, 70], tune: [[4, 82], [8, 79], [12, 77]] },
];

const COMP: [step: number, loud: number, hold: number][][] = [
  [[0, 1, 1.5], [7, 0.55, 0.3], [10, 0.7, 0.8]],
  [[0, 1, 1.3], [6, 0.6, 0.4], [11, 0.65, 0.7]],
];

/** The bar and step a moment falls in. */
const chordAt = (bar: number) => CHORDS[((bar % 8) + 8) % 8]!;

/** The band behind the game. It keeps out of the way of what is played. */
export class Song {
  /** Page time of the first beat. */
  start = 0;
  private next = 0;
  private playing = false;
  /** Bars after which it ends by itself. */
  private bars = Infinity;
  private quiet = false;

  constructor(private readonly sound: Sound) {}

  /** `quiet` leaves only the chords. */
  begin(at: number, bars = Infinity, quiet = false) {
    this.quiet = quiet;
    this.start = at;
    this.next = 0;
    this.bars = bars;
    this.playing = true;
  }

  stop() {
    this.playing = false;
  }

  /** The next place on the fine grid, not before `at`. */
  snap(at: number): number {
    return this.start + Math.ceil((at - this.start) / FINE - 1e-6) * FINE;
  }

  beat(at: number): number {
    return (at - this.start) / BEAT;
  }

  /** A note of the scale that belongs to the chord sounding at that moment. */
  chordTone(index: number, at: number): number {
    const c = chordAt(Math.floor((at - this.start) / BAR));
    const pcs = new Set([c.bass, ...c.keys].map((m) => m % 12));
    for (const d of [0, 1, -1, 2, -2]) {
      const m = SCALE[index + d];
      if (m !== undefined && pcs.has(m % 12)) return index + d;
    }
    return index;
  }

  /** Call once per frame; writes the next moments into the audio queue. */
  tick(now: number) {
    if (!this.playing) return;
    while (this.start + this.next * STEP < now + 0.26) {
      const bar = Math.floor(this.next / 16);
      if (bar >= this.bars) {
        this.playing = false;
        this.end(this.start + this.bars * BAR);
        return;
      }
      const swing = this.next % 2 ? STEP * 0.14 : 0;
      const at = this.start + this.next * STEP + swing;
      if (at > now - 0.02) this.write(bar, this.next % 16, at);
      this.next++;
    }
  }

  private write(bar: number, step: number, at: number) {
    const s = this.sound;
    const c = chordAt(bar);
    // It fills up over the minute; without a clock it breathes.
    const level = this.quiet ? 0 : this.bars < Infinity ? (bar < 2 ? 0 : bar < 8 ? 1 : bar < 16 ? 2 : 3) : [0, 1, 2, 3, 2, 1][Math.floor(bar / 4) % 6]!;

    if (step === 0) s.pad(c.keys.slice(0, 3), at, BAR, 0.017 + 0.004 * level);
    for (const [on, loud, hold] of COMP[bar % 2]!) {
      if (on !== step) continue;
      c.keys.forEach((m, i) => s.play('keys', m, at + i * 0.013, 0.125 * loud * (i === 3 ? 0.8 : 1), -0.22 + i * 0.09, 0.3, hold));
    }
    if (level >= 1) {
      if (step === 0) s.play('bass', c.bass, at, 0.29, 0, 0.04, 0.95);
      if (step === 10) s.play('bass', c.bass + (bar % 2 ? 12 : 7), at, 0.2, 0, 0.04, 0.3);
      if (step === 14 && bar % 4 === 3) s.play('bass', chordAt(bar + 1).bass + 2, at, 0.17, 0, 0.04, 0.16);
    }
    const drum = (name: Hit, gain: number, pan = 0, rate = 1) => s.hit(name, at, gain, pan, 0.1, rate);
    if (level >= 1) {
      if (step % 4 === 2) drum('tick', 0.085, 0.3);
      else if (step % 2 === 1 && level >= 2) drum('tock', 0.03, 0.34);
      else if (step % 4 === 0) drum('tock', 0.045, 0.26);
    }
    if (level >= 2) {
      if (step === 0 || step === 8 || (step === 10 && bar % 2)) drum('kick', step === 0 ? 0.4 : 0.3);
      if (step === 4 || step === 12) drum('snap', 0.14, -0.12);
    }
    if (level >= 3 && step % 2 === 0) drum('shake', step % 4 === 2 ? 0.08 : 0.04, -0.3);
    if (level >= 2 || (level === 1 && bar % 8 >= 4)) {
      for (const [on, m] of c.tune) if (on === step) s.play('glass', m, at, 0.115, 0.18, 0.55);
    }
  }

  /** The last chord, rolled from the bottom up. */
  end(at: number) {
    const s = this.sound;
    s.play('bass', 39, at, 0.42, 0, 0.1);
    [51, 58, 62, 65, 67, 74, 79].forEach((m, i) => s.play('keys', m, at + i * 0.045, 0.16, -0.3 + i * 0.1, 0.45));
    s.pad([58, 62, 67], at, BAR * 1.2, 0.024);
    s.hit('kick', at, 0.3);
    s.play('glass', 87, at + 0.36, 0.08, 0.2, 0.7);
  }
}
