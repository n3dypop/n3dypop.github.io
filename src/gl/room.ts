import * as THREE from 'three';
import { smooth } from './light';

/**
 * What the silver looks into: a painted room with a window on the sunny side,
 * a dark doorway, and a floor with a patch of light. It is painted once, sharp
 * and in blurred steps. Red is how much of the sky a spot shows, green how much
 * of the sun, blue where the window is.
 */

const SIZE = 256;
const STEPS = 5;
/** Blur of the sharpest picture; each step doubles it. */
export const SHARP = 0.03;

const between = (x: number, a: number, b: number, s: number) => smooth(a - s, a + s, x) - smooth(b - s, b + s, x);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

function look(az: number, el: number, s: number, out: Float32Array) {
  const t = 0.02 + s * 1.1;
  // Pale walls and ceiling, a floor that falls away into shade.
  let k = smooth(-0.75, 0.35, el);
  let sky = mix(0.34, 1.12, k);
  let sun = 0.3 * k;
  let glass = 0;
  const paint = (a: number, b: number, w: number) => {
    sky = mix(sky, a, w);
    sun = mix(sun, b, w);
    glass *= 1 - w;
  };
  k = smooth(0.62 - t, 0.98 + t, el);
  paint(1.02, 1.02, k);
  // A tall window with its bars, brighter towards the sun.
  const bar = (d: number) => 1 - smooth(-t * 0.5, t * 0.5, Math.abs(d) - 0.024);
  const bars = 1 - (1 - Math.min(1, s * 4)) * Math.max(bar(az + 0.8), bar(el - 0.34));
  k = between(az, -1.3, -0.3, t) * between(el, -0.3, 0.86, t) * mix(0.25, 1, bars);
  const bright = 1.66 * mix(0.7, 1.08, smooth(-0.3, 0.86, el) * (1 - smooth(-1.1, -0.2, az)));
  paint(bright, bright, k);
  glass += k;
  // A doorway into the dark, and the bright wall beside it.
  paint(0.06, 0, between(az, 0.06, 0.7, t) * (1 - smooth(0.52 - t, 0.52 + t, el)) * 0.96);
  paint(1.05, 1.05, between(az, 0.8, 1.3, t) * between(el, -0.62, 0.8, t) * 0.9);
  // Sun on the floor.
  sun += 0.9 * between(az, -0.6, -0.02, t * 1.4) * between(el, -1.1, -0.66, t * 1.4);
  out[0] = sky;
  out[1] = sun;
  out[2] = glass;
}

/** The half of the world in front of the wall, drawn into a disc. */
export function makeRoom(): THREE.DataTexture {
  const half = THREE.DataUtils.toHalfFloat;
  const c = new Float32Array(3);
  const levels = Array.from({ length: STEPS }, (_, level) => {
    const n = SIZE >> level;
    const data = new Uint16Array(n * n * 4);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        let x = ((i + 0.5) / n) * 2 - 1;
        let y = ((j + 0.5) / n) * 2 - 1;
        const far = Math.hypot(x, y);
        if (far > 1) [x, y] = [x / far, y / far];
        const d = x * x + y * y;
        look(Math.atan2(2 * x, Math.max(1 - d, 0.02)), Math.asin((2 * y) / (1 + d)), SHARP * 2 ** level, c);
        const o = (j * n + i) * 4;
        for (let k = 0; k < 3; k++) data[o + k] = half(c[k]!);
      }
    }
    return { data, width: n, height: n };
  });
  const t = new THREE.DataTexture(levels[0]!.data, SIZE, SIZE, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mipmaps = levels as unknown as THREE.DataTexture['mipmaps'];
  t.generateMipmaps = false;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.needsUpdate = true;
  return t;
}
