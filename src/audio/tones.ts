import { mulberry } from '../gl/light';

/**
 * Every sound on the page is computed here; no recordings are shipped. A tone
 * is a handful of ringing partials, which is what struck stone and metal are.
 */

/** The stones of the game ring as bell, pon, stone, pearl and chime; the rest is the band. */
export type Voice = 'bell' | 'pon' | 'stone' | 'pearl' | 'chime' | 'box' | 'keys' | 'bass' | 'glass';
export type Hit = 'kick' | 'snap' | 'tick' | 'tock' | 'shake' | 'clink' | 'clack';

/** Ratio to the fundamental, loudness, and seconds until it has faded to 1/e. */
type Ring = [ratio: number, gain: number, seconds: number];

const seconds = (n: number, rate: number) => new Float32Array(Math.ceil(n * rate));

/** Add decaying sines. A two-pole resonator needs no sin() per sample. */
function ring(out: Float32Array, rate: number, freq: number, rings: Ring[]) {
  for (const [ratio, gain, fade] of rings) {
    const f = freq * ratio;
    if (f > rate * 0.42) continue;
    const w = (2 * Math.PI * f) / rate;
    const r = Math.exp(-1 / (fade * rate));
    const c = 2 * r * Math.cos(w);
    const d = r * r;
    const n = Math.min(out.length, Math.ceil(fade * rate * 8));
    let before = 0;
    let now = gain * r * Math.sin(w);
    for (let i = 1; i < n; i++) {
      out[i]! += now;
      const next = c * now - d * before;
      before = now;
      now = next;
    }
  }
}

/** A sine that falls onto its pitch: the "pon" of something round. */
function drop(out: Float32Array, rate: number, freq: number, depth: number, fall: number, fade: number, gain: number) {
  let phase = 0;
  const n = Math.min(out.length, Math.ceil(fade * rate * 8));
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    phase += (2 * Math.PI * freq * (1 + depth * Math.exp(-t / fall))) / rate;
    out[i]! += gain * Math.sin(phase) * Math.exp(-t / fade);
  }
}

/** Noise between two corners, fading out. */
function puff(out: Float32Array, rate: number, low: number, high: number, rise: number, fade: number, gain: number, seed = 5) {
  const rand = mulberry(seed);
  const a = 1 - Math.exp((-2 * Math.PI * high) / rate);
  const b = 1 - Math.exp((-2 * Math.PI * low) / rate);
  let l1 = 0;
  let l2 = 0;
  let h = 0;
  const n = Math.min(out.length, Math.ceil((rise + fade * 7) * rate));
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    l1 += (rand() * 2 - 1 - l1) * a;
    l2 += (l1 - l2) * a;
    h += (l2 - h) * b;
    out[i]! += gain * (l2 - h) * (t < rise ? t / rise : Math.exp(-(t - rise) / fade));
  }
}

/** Soften the first moment, end in silence, and bring the peak to 1. */
function finish(out: Float32Array, rate: number, attack: number): Float32Array {
  const rise = Math.max(1, Math.round(attack * rate));
  for (let i = 0; i < rise; i++) out[i]! *= 0.5 - 0.5 * Math.cos((Math.PI * i) / rise);
  const tail = Math.min(out.length, Math.round(0.04 * rate));
  for (let i = 0; i < tail; i++) out[out.length - 1 - i]! *= i / tail;
  let peak = 1e-6;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  for (let i = 0; i < out.length; i++) out[i]! /= peak;
  return out;
}

/** Push it into a soft ceiling, which rounds the loud part and warms it. */
function warm(out: Float32Array, drive: number): Float32Array {
  const top = Math.tanh(drive);
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh(out[i]! * drive) / top;
  return out;
}

export function tone(voice: Voice, midi: number, rate: number): Float32Array {
  const f = 440 * 2 ** ((midi - 69) / 12);
  const long = Math.sqrt(330 / f); // low notes ring longer
  switch (voice) {
    case 'bell': {
      // A small glass bell, touched with a fingertip.
      const out = seconds(2.4, rate);
      ring(out, rate, f, [
        [1, 1, 0.62 * long],
        [1.0026, 0.44, 0.86 * long],
        [2.001, 0.24, 0.4 * long],
        [2.76, 0.14, 0.26 * long],
        [5.41, 0.13, 0.13 * long],
        [8.9, 0.07, 0.05 * long],
      ]);
      puff(out, rate, 2400, 8600, 0.0003, 0.003, 0.14);
      return finish(out, rate, 0.0016);
    }
    case 'pon': {
      // A thumb piano: the bead pops, the note stays.
      const out = seconds(1.5, rate);
      ring(out, rate, f, [
        [1, 1, 0.34 * long],
        [1.0032, 0.42, 0.52 * long],
        [2.004, 0.13, 0.2 * long],
        [3.97, 0.27, 0.09 * long],
        [6.27, 0.13, 0.05 * long],
        [9.1, 0.08, 0.026],
      ]);
      drop(out, rate, f / 2, 1.4, 0.012, 0.032, 0.5);
      puff(out, rate, 260, 2300, 0.0005, 0.01, 0.8);
      return finish(out, rate, 0.0012);
    }
    case 'stone': {
      // A bar of stone, tuned as a marimba is: two octaves up to its first overtone.
      const out = seconds(1.1, rate);
      ring(out, rate, f, [
        [1, 1, 0.24 * long],
        [1.0028, 0.34, 0.34 * long],
        [2.01, 0.08, 0.12 * long],
        [3.98, 0.3, 0.075 * long],
        [9.7, 0.16, 0.022],
      ]);
      puff(out, rate, 620, 3600, 0.0004, 0.006, 0.5);
      return finish(out, rate, 0.0013);
    }
    case 'pearl': {
      // A celesta: a soft hammer on a steel plate over a wooden box.
      const out = seconds(2, rate);
      ring(out, rate, f, [
        [1, 1, 0.5 * long],
        [1.0018, 0.4, 0.66 * long],
        [2.002, 0.36, 0.3 * long],
        [3.01, 0.06, 0.16 * long],
        [4.02, 0.17, 0.12 * long],
        [7.4, 0.07, 0.05 * long],
        [11.3, 0.03, 0.02],
      ]);
      puff(out, rate, 240, 2600, 0.001, 0.008, 0.24);
      return finish(out, rate, 0.0032);
    }
    case 'chime': {
      // A silver tube. Its overtones are its own, so they stay quiet.
      const out = seconds(3, rate);
      ring(out, rate, f, [
        [1, 1, 0.95 * long],
        [1.0021, 0.62, 1.15 * long],
        [2.756, 0.2, 0.55 * long],
        [5.404, 0.18, 0.26 * long],
        [8.93, 0.08, 0.1 * long],
      ]);
      puff(out, rate, 3000, 9000, 0.0003, 0.002, 0.08);
      return finish(out, rate, 0.0014);
    }
    case 'box': {
      const out = seconds(2.2, rate);
      ring(out, rate, f, [
        [1, 1, 0.62 * long],
        [1.0021, 0.36, 0.9 * long],
        [2.003, 0.15, 0.4 * long],
        [3.01, 0.05, 0.22 * long],
        [5.42, 0.2, 0.16 * long],
        [8.7, 0.1, 0.06 * long],
      ]);
      puff(out, rate, 1800, 5200, 0.0004, 0.004, 0.12);
      return finish(out, rate, 0.0015);
    }
    case 'keys': {
      // An electric piano: a tine that speaks first, and a round tone after it.
      const out = seconds(3.4, rate);
      ring(out, rate, f, [
        [1, 1, 1.05 * long],
        [1.0007, 0.6, 1.5 * long],
        [2.001, 0.2, 0.6 * long],
        [3.002, 0.1, 0.34 * long],
        [4.01, 0.05, 0.24 * long],
        [7.02, 0.085, 0.1 * long],
        [14.1, 0.05, 0.03],
      ]);
      puff(out, rate, 90, 1400, 0.002, 0.014, 0.16);
      return warm(finish(out, rate, 0.005), 1.5);
    }
    case 'bass': {
      const out = seconds(1.8, rate);
      ring(out, rate, f, [
        [1, 1, 0.55],
        [2, 0.22, 0.26],
        [3, 0.08, 0.13],
        [4, 0.03, 0.07],
      ]);
      puff(out, rate, 60, 420, 0.002, 0.014, 0.24);
      return warm(finish(out, rate, 0.008), 1.3);
    }
    case 'glass': {
      const out = seconds(3.2, rate);
      ring(out, rate, f, [
        [1, 1, 1.05 * long],
        [1.0016, 0.5, 1.2 * long],
        [2.32, 0.07, 0.4 * long],
        [3.99, 0.16, 0.24 * long],
        [10.1, 0.04, 0.05],
      ]);
      return finish(out, rate, 0.009);
    }
  }
}

export function hit(name: Hit, rate: number): Float32Array {
  switch (name) {
    case 'kick': {
      const out = seconds(0.5, rate);
      drop(out, rate, 47, 1.7, 0.026, 0.1, 1);
      puff(out, rate, 80, 500, 0.001, 0.008, 0.25);
      return finish(out, rate, 0.002);
    }
    case 'snap': {
      // Fingers: three tiny slaps, too close to tell apart.
      const out = seconds(0.3, rate);
      for (const [late, gain] of [[0, 0.5], [0.008, 0.7], [0.019, 1]] as const) {
        const part = seconds(0.2, rate);
        puff(part, rate, 1100, 3600, 0.0006, late > 0.015 ? 0.034 : 0.004, gain, 9);
        ring(part, rate, 1780, [[1, 0.1 * gain, 0.012]]);
        const from = Math.round(late * rate);
        for (let i = 0; i < part.length && from + i < out.length; i++) out[from + i]! += part[i]!;
      }
      return finish(out, rate, 0.001);
    }
    case 'tick': // a glass thread
    case 'tock': {
      const out = seconds(0.14, rate);
      const f = name === 'tick' ? 6100 : 4700;
      ring(out, rate, f, [[1, 1, 0.013], [1.38, 0.6, 0.009], [1.83, 0.34, 0.006]]);
      puff(out, rate, 5200, 11000, 0.0003, 0.005, 0.5, name === 'tick' ? 3 : 4);
      return finish(out, rate, 0.0006);
    }
    case 'shake': {
      const out = seconds(0.3, rate);
      puff(out, rate, 4600, 10500, 0.022, 0.026, 1, 12);
      return finish(out, rate, 0.004);
    }
    case 'clink': {
      // Two small beads meeting.
      const out = seconds(0.16, rate);
      ring(out, rate, 3650, [[1, 1, 0.011], [1.52, 0.5, 0.008], [2.31, 0.24, 0.005]]);
      puff(out, rate, 1400, 6000, 0.0002, 0.0016, 0.3, 7);
      return finish(out, rate, 0.0006);
    }
    case 'clack': {
      // Two big ones: more body, less ring.
      const out = seconds(0.18, rate);
      ring(out, rate, 1720, [[1, 1, 0.009], [1.61, 0.7, 0.007], [2.77, 0.4, 0.006], [4.3, 0.16, 0.004]]);
      drop(out, rate, 420, 0.6, 0.004, 0.007, 0.5);
      puff(out, rate, 700, 4200, 0.0003, 0.002, 0.4, 8);
      return finish(out, rate, 0.0007);
    }
  }
}

/** A room with plaster walls, one channel. */
export function room(rate: number, length: number, seed: number): Float32Array {
  const rand = mulberry(seed);
  const out = seconds(length, rate);
  let l = 0;
  let h = 0;
  const from = Math.round(0.011 * rate);
  for (let i = from; i < out.length; i++) {
    const t = (i - from) / rate;
    // The high end is gone first.
    const corner = 900 + 6200 * Math.exp(-t / 0.3);
    l += (rand() * 2 - 1 - l) * (1 - Math.exp((-2 * Math.PI * corner) / rate));
    h += (l - h) * (1 - Math.exp((-2 * Math.PI * 170) / rate));
    out[i] = (l - h) * Math.exp(-t / (length * 0.21)) * Math.min(1, t / 0.012);
  }
  for (let k = 0; k < 9; k++) {
    const i = from + Math.round((0.004 + rand() * 0.05) * rate);
    out[i]! += (rand() > 0.5 ? 1 : -1) * 0.5 * (1 - k / 11);
  }
  let energy = 0;
  for (const v of out) energy += v * v;
  const k = 1 / Math.sqrt(energy);
  for (let i = 0; i < out.length; i++) out[i]! *= k;
  return out;
}
