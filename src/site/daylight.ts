import * as THREE from 'three';
import { DARK, hourAt, light, setDay, smooth, type Hour } from '../gl/light';
import { isSmall, type Box, type Scene } from './scene';

/** Sun and sky, morning to night. Together they light the paper; the sky alone is its shade. */
const MORNING = { sun: [0.53, 0.48, 0.39], sky: [0.41, 0.4, 0.54] } as const;
const NOON = { sun: [0.54, 0.51, 0.43], sky: [0.455, 0.43, 0.51] } as const;
const AFTERNOON = { sun: [0.6, 0.45, 0.27], sky: [0.42, 0.35, 0.46] } as const;
const EVENING = { sun: [0.66, 0.38, 0.18], sky: [0.4, 0.28, 0.4] } as const;
const GOLD = { sun: [0.66, 0.36, 0.17], sky: [0.27, 0.17, 0.27] } as const;
const DUSK = { sun: [0.62, 0.23, 0.11], sky: [0.105, 0.042, 0.088] } as const;
const AFTER = { sun: [0.16, 0.05, 0.06], sky: [0.05, 0.02, 0.048] } as const;
const NIGHT = { sun: [0.12, 0.125, 0.19], sky: [0.018, 0.009, 0.024] } as const;

/** Each kind of work has its own time of the day: its light, where the sun stands, and the window it comes through. */
const TIMES = [
  { light: MORNING, sun: [-0.62, 0.55, 0.5], cols: 2, rows: 4, hard: 1 },
  { light: NOON, sun: [-0.12, 0.9, 0.52], cols: 2, rows: 2, hard: 1 },
  { light: AFTERNOON, sun: [0.52, 0.52, 0.52], cols: 1, rows: 9, hard: 0.8 },
  { light: EVENING, sun: [0.84, 0.34, 0.46], cols: 4, rows: 2, hard: 1.15 },
] as const;

interface Pane {
  x: number;
  y: number;
  w: number;
  h: number;
  cols: number;
  rows: number;
  soft: number;
}

/** A linear colour as the screen shows it. */
const shown = (c: readonly number[]) =>
  `rgb(${c.map((v) => Math.round(255 * (v < 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))).join(' ')})`;

interface Aim {
  y: number;
  sun: THREE.Vector3;
}

interface Places {
  page: number;
  view: number;
  /** The four kinds of work. */
  families: Box[];
  /** Where charms hang side by side, or a large one alone. */
  rows: { box: Box; large: boolean }[];
  play: Box;
  field: Box;
  moon: Box;
}

/**
 * One day from the top of the page to the end. Among the works the whole wall
 * shares one hour, which goes by the scroll. After them colours belong to places
 * on the wall, so words keep their contrast while the night falls.
 */
export class Daylight {
  private hours: Hour[] = [];
  private aims: Aim[] = [];
  private panes: Pane[] = [];
  private readonly sun = new THREE.Vector3();
  private page = 1;
  /** Where the works begin and end. */
  private span = [0, 0] as [number, number];
  /** 0 before the sun has come out, 1 after. */
  out = 0;

  constructor(private readonly scene: Scene) {}

  /** The colour of the wall at a height of the page, as it is now. */
  shade(y: number) {
    const dim = light.uDim.value;
    return shown(hourAt(this.hours, y).sky.map((v, i) => v + (DARK[i]! - v) * dim));
  }

  /** The bare wall in the shade, for behind the canvas: a quick scroll gets ahead of it. */
  get css() {
    return `linear-gradient(${this.hours.map(({ y, sky }) => `${shown(sky)} ${Math.round(y)}px`).join(', ')})`;
  }

  layout({ page, view, families, rows, play, field, moon }: Places) {
    const { width: W } = this.scene;
    const small = isSmall(this.scene);
    const last = families.at(-1)!;
    const end = last.top + last.height;
    this.span = [families[0]!.top, end];
    const foot = field.top + field.height;
    // Where the last words begin, near enough.
    const words = { top: Math.max(moon.top + (small ? 0 : 60), foot + 180) };

    this.hours = [
      { y: 0, ...MORNING },
      ...families.flatMap(({ top, height }, i) => [0.2, 0.84].map((part) => ({ y: top + height * part, ...TIMES[i]!.light }))),
      { y: end + (play.top - end) * 0.5, ...GOLD },
      { y: play.top - 60, ...DUSK },
      { y: foot - 60, ...DUSK },
      { y: foot + (words.top - foot) * 0.34, ...AFTER },
      { y: foot + (words.top - foot) * 0.8, ...NIGHT },
      { y: page, ...NIGHT },
    ];
    setDay(this.hours, page);
    this.page = page;

    const aim = (y: number, [x, h, z]: readonly [number, number, number]): Aim => ({ y, sun: new THREE.Vector3(x, h, z).normalize() });
    this.aims = [
      aim(view * 0.5, [-0.62, 0.6, 0.52]),
      ...families.map(({ top, height }, i) => aim(top + height / 2, TIMES[i]!.sun)),
      aim(play.top - 100, [0.84, 0.3, 0.44]),
      aim(field.top + field.height * 0.5, [0.8, 0.34, 0.5]),
      aim(moon.top + moon.height * 0.4, [-0.46, 0.66, 0.6]),
    ];

    const soft = small ? 9 : 13;
    this.panes = [
      small
        ? { x: W * 0.58, y: view * 0.4, w: W * 0.5, h: view * 0.4, cols: 2, rows: 3, soft }
        : { x: W * 0.6, y: view * 0.42, w: W * 0.33, h: view * 0.52, cols: 3, rows: 3, soft },
    ];
    for (const { box, large } of rows) {
      const i = families.findLastIndex((f) => box.top >= f.top);
      const { cols, rows: bars, hard } = TIMES[i]!;
      const pane = { cols, rows: bars, soft: soft * hard };
      // The sun falls on a large one, and leaves the wall beside it to its screen.
      if (large) this.panes.push({ ...pane, x: box.x + box.width / 2, y: box.top + (small ? 190 : 340), w: box.width * (small ? 0.44 : 0.4), h: small ? 190 : 310 });
      else this.panes.push({ ...pane, x: W * (small ? 0.5 : [0.52, 0.47, 0.5, 0.5][i]!), y: box.top + (small ? 130 : 175), w: W * (small ? 0.42 : [0.32, 0.24, 0.27, 0.38][i]!), h: small ? 130 : 180 });
    }
    // The last sun of the day leans a lot, and must end above the next title.
    const lean = 0.61;
    const low = play.top - end;
    const deep = Math.min(160, low * 0.24);
    const broad = Math.min(W * 0.36, ((low + 86) / 2 - deep) / lean);
    this.panes.push({ x: W * 0.4, y: play.top - 44 - deep - broad * lean, w: broad, h: deep, cols: 4, rows: 2, soft: soft * 1.3 });
    // Low and long over the game, under the words that explain it.
    const wide = W * (small ? 0.44 : 0.3);
    const tall = field.height * (small ? 0.2 : 0.19);
    this.panes.push({ x: W * 0.5, y: field.top + tall + wide * 0.62 + 14, w: wide, h: tall, cols: small ? 2 : 4, rows: 2, soft: soft * 1.2 });
    // The moon draws its own window.
    this.panes.push({ x: moon.x + moon.width * 0.48, y: moon.top + moon.height * 0.52, w: Math.min(moon.width * 0.5, 300), h: moon.height * 0.42, cols: 2, rows: 3, soft });
  }

  /** Where the sun stands when this height of the page is in the middle of the window. */
  private aimAt(y: number, out: THREE.Vector3) {
    let k = 0;
    while (k < this.aims.length - 2 && this.aims[k + 1]!.y < y) k++;
    const a = this.aims[k]!;
    const b = this.aims[k + 1]!;
    return out.copy(a.sun).lerp(b.sun, smooth(a.y, b.y, y)).normalize();
  }

  step(dt: number, time: number, middle: number) {
    const { still } = this.scene;
    this.out = still ? 1 : Math.min(1, this.out + dt / 1.6);
    // Now and then something thin passes before the sun.
    const cloud = still ? 0 : smooth(0.62, 1, 0.5 + 0.5 * Math.sin(time * 0.19) * Math.sin(time * 0.073 + 1.3));
    light.uClear.value = smooth(0, 1, this.out) * (1 - 0.34 * cloud);
    this.aimAt(middle, light.uSun.value);
    const [from, to] = this.span;
    light.uMiddle.value = -middle;
    light.uEven.value = 0.92 * smooth(from - 500, from + 100, middle) * (1 - smooth(to - 700, to - 150, middle));
    const near = [...this.panes].sort((a, b) => Math.abs(a.y - middle) - a.h - Math.abs(b.y - middle) + b.h);
    for (let i = 0; i < light.uPane.value.length; i++) {
      const p = near[i];
      if (!p) {
        light.uPane.value[i]!.set(0, 1e6, 1, 1);
        continue;
      }
      light.uPane.value[i]!.set(p.x, -p.y, p.w, p.h);
      const s = this.aimAt(p.y, this.sun);
      light.uBars.value[i]!.set(-s.x * 0.72, p.cols, p.rows, p.soft);
    }
  }

  /** Light another, smaller wall for a moment: one window, late in the day. */
  borrow<T>(width: number, height: number, draw: () => T): T {
    const { uSun, uPane, uBars, uClear } = light;
    const sun = uSun.value.clone();
    const clear = uClear.value;
    const others = [light.uEven, light.uDim, light.uAway, light.uThrow];
    const were = others.map((u) => u.value);
    others.forEach((u) => (u.value = 0));
    const panes = uPane.value.map((v) => v.clone());
    const bars = uBars.value.map((v) => v.clone());
    const late = { sun: [0.6, 0.38, 0.2], sky: [0.4, 0.33, 0.46] } as const;
    setDay([{ y: 0, ...late }, { y: height, ...late }], height);
    uSun.value.set(0.62, 0.5, 0.6).normalize();
    uClear.value = 1;
    uPane.value.forEach((v) => v.set(0, 1e6, 1, 1));
    uPane.value[0]!.set(width * 0.5, -height * 0.45, width * 0.37, height * 0.33);
    uBars.value[0]!.set(-0.4, 3, 2, 14);
    try {
      return draw();
    } finally {
      uSun.value.copy(sun);
      uClear.value = clear;
      others.forEach((u, i) => (u.value = were[i]!));
      panes.forEach((v, i) => uPane.value[i]!.copy(v));
      bars.forEach((v, i) => uBars.value[i]!.copy(v));
      setDay(this.hours, this.page);
    }
  }
}
