import * as THREE from 'three';

type Rgb = readonly [number, number, number];

/** How the light stands at one height of the page. */
export interface Hour {
  /** Page position from the top. */
  y: number;
  sun: Rgb;
  sky: Rgb;
}

/** Windows the sun comes through, as they fall on the wall. */
const PANES = 3;
/** Page pixels the leaves take before they repeat. */
const LEAVES = 1240;

/** What is left of the sky when the room is dark. */
export const DARK: Rgb = [0.05, 0.024, 0.058];

/** What every material agrees on: the sun, the sky, the window and the wall. */
export const light = {
  uTime: { value: 0 },
  /** Towards the sun. */
  uSun: { value: new THREE.Vector3(-0.56, 0.62, 0.55).normalize() },
  /** Down the page: the sun's colour in the first row, the sky's in the second. */
  uDay: { value: null as unknown as THREE.Texture },
  uPage: { value: 1 },
  /** How far the sun is out: 0 behind a cloud, 1 clear. */
  uClear: { value: 1 },
  uWallZ: { value: -60 },
  /** Centre and half size of each patch of sun. */
  uPane: { value: Array.from({ length: PANES }, () => new THREE.Vector4(0, 1e6, 1, 1)) },
  /** Slant, columns, rows, softness of its edges. */
  uBars: { value: Array.from({ length: PANES }, () => new THREE.Vector4(0.6, 2, 3, 4)) },
  uMasks: { value: null as unknown as THREE.Texture },
  uLeafy: { value: 1 },
  /** What the silver looks into. */
  uRoom: { value: null as unknown as THREE.Texture },
  /** Light thrown back onto the wall by the silver, and the part of the wall it covers. */
  uGlow: { value: null as unknown as THREE.Texture },
  uGlowOn: { value: 1 },
  uView: { value: new THREE.Vector4(0, 0, 1, 1) },
  uShadow: { value: null as unknown as THREE.Texture },
  uShadowMatrix: { value: new THREE.Matrix4() },
  uShadowTexel: { value: 1 / 2048 },
  uShadowOn: { value: 1 },
  /** How much of the view shares one hour, and the height that tells it. */
  uEven: { value: 0 },
  uMiddle: { value: 0 },
  /** 1 is a dark room with one blade of sun left in it. */
  uDim: { value: 0 },
  /** Where that falls on the wall: centre and half size, and its slant. */
  uBeam: { value: new THREE.Vector4(0, 1e6, 1, 1) },
  uSlant: { value: 0.7 },
  /** How much of it there is: it goes out before it comes in elsewhere. */
  uLamp: { value: 1 },
  /** 1 when everything that is not held has gone into the dark. */
  uAway: { value: 0 },
  /** What silver held to the light throws on the wall: centre and half size, how bright it is, how sharp, and where it comes from. */
  uPicture: { value: null as unknown as THREE.Texture },
  uFrame: { value: new THREE.Vector4(0, 1e6, 1, 1) },
  uThrow: { value: 0 },
  uFocus: { value: 0 },
  uFrom: { value: new THREE.Vector2() },
  /** Centre and half size of what is to be read there. In the dark the silver throws nothing on it. */
  uWords: { value: new THREE.Vector4(0, 1e6, 1, 1) },
};

/** Even noise, a value for each pixel. */
export const GRIT_GLSL = /* glsl */ `
float grit(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }`;

export const LIGHT_GLSL = /* glsl */ `
uniform float uTime;
uniform vec3 uSun;
uniform sampler2D uDay;
uniform float uPage;
uniform float uClear;
uniform float uWallZ;
uniform vec4 uPane[${PANES}];
uniform vec4 uBars[${PANES}];
uniform sampler2D uMasks;
uniform float uLeafy;
uniform highp sampler2DShadow uShadow;
uniform mat4 uShadowMatrix;
uniform float uShadowTexel;
uniform float uShadowOn;
uniform float uEven;
uniform float uMiddle;
uniform float uDim;
uniform vec4 uBeam;
uniform float uSlant;
uniform float uLamp;
uniform float uAway;
#define LEAVES ${LEAVES}.0

float hour(float y) { return -mix(y, uMiddle, uEven) / uPage; }
vec3 sunColour(float y) { return mix(texture(uDay, vec2(hour(y), 0.25)).rgb * uClear, vec3(1.02, 0.86, 0.66), uDim); }
vec3 skyColour(float y) { return mix(texture(uDay, vec2(hour(y), 0.75)).rgb, vec3(${DARK.join(', ')}), uDim); }

float rise(float x, float s) { return smoothstep(-s, s, x); }
// Eyes open in the evening: what shines keeps shining, though there is less light.
float waking(vec3 white) { return pow(clamp(0.8 / dot(white, vec3(0.3, 0.5, 0.2)), 1.0, 6.0), 0.72); }

float pane(vec2 p, vec4 w, vec4 k) {
  vec2 q = p - w.xy;
  q.y += q.x * k.x;
  vec2 cell = 2.0 * w.zw / k.yz;
  vec2 a = w.zw - abs(q);
  vec2 c = min(a, cell * (0.5 - abs(fract((q + w.zw) / cell) - 0.5)));
  return rise(a.x, k.w) * rise(a.y, k.w) * rise(c.x - k.w * 0.55, k.w * 0.9) * rise(c.y - k.w * 0.4, k.w * 0.9);
}

// Through the window, past the leaves.
float daylight(vec2 p) {
  float m = pane(p, uPane[0], uBars[0]) + pane(p, uPane[1], uBars[1]) + pane(p, uPane[2], uBars[2]);
  if (m < 0.002 || uLeafy < 0.01) return min(m, 1.0);
  // Each bough swings a little on its own.
  vec2 near = p + vec2(sin(uTime * 0.53 + p.y * 0.0016), cos(uTime * 0.41 + p.x * 0.0013)) * 7.0;
  vec2 far = p + vec2(cos(uTime * 0.34 + p.y * 0.0011), sin(uTime * 0.29 + p.x * 0.0017)) * 13.0;
  float a = texture(uMasks, near / LEAVES).r;
  float b = texture(uMasks, far / LEAVES + vec2(0.31, 0.12)).g;
  return min(m, 1.0) * (1.0 - uLeafy * 0.94 * a) * (1.0 - uLeafy * 0.72 * b);
}

// All that comes in when the room is dark. A bar of the window crosses it.
float blade(vec2 p) {
  vec2 q = p - uBeam.xy;
  q.y += q.x * uSlant;
  return uLamp * rise(uBeam.z - abs(q.x), 16.0) * rise(uBeam.w - abs(q.y), 26.0) * rise(abs(q.y - uBeam.w * 0.16) - 5.0, 6.0);
}

// How much sun reaches a point of the wall.
float sunOnWall(vec2 p) {
  float lit = 0.0;
  if (uDim < 1.0) lit += daylight(p) * (1.0 - uDim);
  if (uDim > 0.0) lit += blade(p) * uDim;
  return lit;
}

// The same for anything in front of the wall.
float sunAt(vec3 p) { return sunOnWall(p.xy + uSun.xy * (uWallZ - p.z) / uSun.z); }

float shadowAt(vec3 world, vec3 n) {
  if (uShadowOn < 0.5) return 1.0;
  vec3 c = (uShadowMatrix * vec4(world + n * 1.1, 1.0)).xyz * 0.5 + 0.5;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  // Written out, since Direct3D compilers dislike samples in a loop.
  vec3 o = vec3(uShadowTexel * 0.8, -uShadowTexel * 0.8, 0.0);
  return 0.25 * (texture(uShadow, c + o.xxz) + texture(uShadow, c + o.xyz) + texture(uShadow, c + o.yxz) + texture(uShadow, c + o.yyz));
}

vec3 toDisplay(vec3 c) {
  // Straight up to the paper's white, then a shoulder for what shines.
  c = mix(c, 0.86 + 0.14 * (1.0 - exp((0.86 - c) / 0.14)), step(0.86, c));
  return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
}
${GRIT_GLSL}
`;

// ---------------------------------------------------------------- the day

const ROW = 256;
const half = THREE.DataUtils.toHalfFloat;
const day = new Uint16Array(ROW * 2 * 4);

/** Lay the hours down the page. They must come in order. */
export function setDay(hours: readonly Hour[], height: number) {
  if (!light.uDay.value) {
    const t = new THREE.DataTexture(day, ROW, 2, THREE.RGBAFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    light.uDay.value = t;
  }
  light.uPage.value = height;
  for (let i = 0; i < ROW; i++) {
    const { sun, sky } = hourAt(hours, ((i + 0.5) / ROW) * height);
    for (const [row, c] of [sun, sky].entries()) {
      for (let k = 0; k < 4; k++) day[(row * ROW + i) * 4 + k] = half(k < 3 ? c[k]! : 1);
    }
  }
  light.uDay.value.needsUpdate = true;
}

export function hourAt(hours: readonly Hour[], y: number): Hour {
  let k = 0;
  while (k < hours.length - 2 && hours[k + 1]!.y < y) k++;
  const a = hours[k]!;
  const b = hours[k + 1] ?? a;
  const t = smooth(a.y, b.y, y);
  const mix = (p: Rgb, q: Rgb): Rgb => [0, 1, 2].map((i) => p[i]! + (q[i]! - p[i]!) * t) as unknown as Rgb;
  return { y, sun: mix(a.sun, b.sun), sky: mix(a.sky, b.sky) };
}

// ---------------------------------------------------------------- the leaves outside

/** Blur a tiling picture in place, three times over, which is close to a round spot. */
function blur(px: Float32Array, size: number, r: number) {
  const line = new Float32Array(size);
  const w = 1 / (2 * r + 1);
  for (let pass = 0; pass < 6; pass++) {
    const across = pass % 2 === 0;
    for (let j = 0; j < size; j++) {
      const at = (i: number) => (across ? j * size + i : i * size + j);
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += px[at((i + size) % size)]!;
      for (let i = 0; i < size; i++) {
        line[i] = sum * w;
        sum += px[at((i + r + 1) % size)]! - px[at((i - r + size) % size)]!;
      }
      for (let i = 0; i < size; i++) px[at(i)] = line[i]!;
    }
  }
}

/**
 * Twigs in front of the window, drawn once and tiled. They are far from the
 * wall, so their shadows are soft: one bough in red, one further off in green.
 * Blue is the grain of the plaster. No canvas has a hand in it, for browsers
 * that guard against being recognised hand nothing but noise to a page that reads one.
 */
export function makeMasks(): THREE.Texture {
  const size = 512;
  const rand = mulberry(23);
  const grey = new Float32Array(size * size);
  const inside = (v: number) => ((v % size) + size) % size;

  /** Fill an outline without hollows. Where it leaves the tile, it comes in again on the other side. */
  const fill = (outline: [x: number, y: number][]) => {
    const ys = outline.map(([, y]) => y);
    for (let y = Math.floor(Math.min(...ys)) + 0.125; y < Math.max(...ys); y += 0.25) {
      let a = Infinity;
      let b = -Infinity;
      outline.forEach(([x0, y0], i) => {
        const [x1, y1] = outline[(i + 1) % outline.length]!;
        if (y0 <= y === y1 <= y) return;
        const x = x0 + ((x1 - x0) * (y - y0)) / (y1 - y0);
        a = Math.min(a, x);
        b = Math.max(b, x);
      });
      for (let x = Math.floor(a); x < b; x++) {
        const i = inside(Math.floor(y)) * size + inside(x);
        grey[i] = Math.min(255, grey[i]! + 63.75 * (Math.min(b, x + 1) - Math.max(a, x)));
      }
    }
  };
  const leaf = (x: number, y: number, a: number, l: number, w: number) => {
    const c = Math.cos(a);
    const s = Math.sin(a);
    // Two bows between the stalk and the tip.
    const bow = (t: number, side: number): [number, number] => {
      const u = 1 - t;
      const along = l * (0.75 * u * u * t + 2.1 * u * t * t + t ** 3);
      const off = side * w * (3 * u * u * t + 2.7 * u * t * t);
      return [x + along * c - off * s, y + along * s + off * c];
    };
    const parts = Array.from({ length: 12 }, (_, i) => i / 12);
    fill([...parts.map((t) => bow(t, -1)), ...parts.map((t) => bow(1 - t, 1))]);
  };
  const bough = (x: number, y: number, a: number, n: number, big: number) => {
    for (let i = 0; i < n; i++) {
      const l = big * (0.75 + rand() * 0.5) * (1 - (i / n) * 0.35);
      const side = i % 2 ? 1 : -1;
      if (rand() > 0.12) leaf(x, y, a + side * (0.5 + rand() * 0.6), l, l * (0.17 + rand() * 0.09));
      const step = big * (0.32 + rand() * 0.22);
      const nx = x + Math.cos(a) * step;
      const ny = y + Math.sin(a) * step;
      const half = 1.6 * (1 - i / n) + 0.4;
      const [ox, oy] = [-Math.sin(a) * half, Math.cos(a) * half];
      fill([[x + ox, y + oy], [nx + ox, ny + oy], [nx - ox, ny - oy], [x - ox, y - oy]]);
      [x, y] = [nx, ny];
      a += (rand() - 0.44) * 0.32;
    }
    leaf(x, y, a, big * 0.7, big * 0.13);
  };

  const out = new Uint8Array(size * size * 4);
  const draw = (channel: number, soft: number, boughs: () => void) => {
    grey.fill(0);
    boughs();
    blur(grey, size, soft);
    for (let i = 0; i < grey.length; i++) out[i * 4 + channel] = grey[i]!;
  };
  draw(0, 2, () => {
    bough(-10, 160, -0.28, 12, 62);
    bough(120, 430, -0.72, 9, 54);
  });
  draw(1, 7, () => {
    bough(40, 60, 0.5, 12, 92);
    bough(300, 380, -0.3, 10, 84);
  });
  const fine = new Float32Array(size * size).map(() => rand() - 0.5);
  const coarse = fine.slice();
  blur(fine, size, 1);
  blur(coarse, size, 4);
  for (let i = 0; i < fine.length; i++) {
    out[i * 4 + 2] = Math.min(255, Math.max(0, 128 + 330 * fine[i]! + 900 * coarse[i]!));
    out[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(out, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

// ---------------------------------------------------------------- helpers

export function mulberry(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(Math.max((x - a) / (b - a || 1), 0), 1);
  return t * t * (3 - 2 * t);
};
