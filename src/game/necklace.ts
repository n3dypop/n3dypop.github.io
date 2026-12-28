import type { Beads } from '../gl/beads';
import type { P3 } from '../gl/chain';
import type { Wires } from '../gl/wires';
import { SILVER } from './kinds';
import { Strand, type Run, type Small } from './strand';

export type { Run, Small };

/** Where a necklace hangs. */
export interface Place {
  left: P3;
  right: P3;
  /** How deep the first thread hangs, and how much height there is for all of them. */
  first: number;
  tall: number;
  /** Radius of the widest bead. */
  bead: number;
  z: number;
}

interface Flight {
  bead: Small;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  r: number;
  at: number;
  long: number;
}

/** A bead whose thread has been cut. */
interface Loose {
  kind: number;
  r: number;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  spin: number;
  wait: number;
}

/** Centimetres of a small bead. */
const BEAD_CM = 0.6;
export const lengthOf = (beads: number) => Math.round(beads * BEAD_CM);

/** Strands of small beads between two silver bars, as they are won. */
export class Necklace {
  readonly strands: Strand[] = [];
  readonly runs: Run[] = [];
  /** Beads strung so far, and how many of them have arrived. */
  count = 0;
  landed = 0;
  onLand?: (bead: Small, x: number) => void;
  private readonly leaving: Strand[] = [];
  private all: Small[] = [];
  private flights: Flight[] = [];
  private loose: Loose[] = [];
  private place: Place = { left: [0, 0, 0], right: [100, 0, 0], first: 40, tall: 200, bead: 6, z: 0 };
  /** Threads begun since the start. */
  private made = 0;
  private gap = 20;

  private get small() {
    return this.place.bead < 5;
  }
  private get tight() {
    return this.place.bead * 2.3;
  }
  /** Threads that find room. */
  private get most() {
    return Math.max(4, Math.floor((this.place.tall - this.place.first) / this.tight) + 1);
  }

  /** Something is still on its way. */
  get busy() {
    return this.landed < this.count || this.loose.length > 0;
  }

  /** Page height of the lowest thread. */
  get foot() {
    return this.lowest(this.strands.length - 1);
  }

  private lowest(j: number) {
    const { left, first } = this.place;
    return left[1] - first - this.wish() * Math.max(0, j);
  }

  /** How far apart the threads hang: closer, the more there are. */
  private wish() {
    const { bead, tall, first } = this.place;
    return Math.min(bead * 3.5, Math.max(this.tight, (tall - first) / Math.max(1, this.strands.length - 1)));
  }

  // -------------------------------------------------------------- layout

  layout(place: Place) {
    const was = this.place;
    this.place = place;
    const same = was.bead === place.bead && was.right[0] - was.left[0] === place.right[0] - place.left[0] && was.tall === place.tall;
    if (!same && this.all.length) {
      // Another window, another width: string the same beads again.
      const all = this.all;
      this.clear();
      for (const b of all) this.string1(b);
      this.strands.forEach((s) => s.settle(place.bead));
      for (const b of all) if (b.state === 'strung') [b.s, b.v] = [b.want, 0];
      this.all = all;
    }
    this.gap = this.wish();
    this.strands.forEach((s, j) => this.hang(s, j, 1));
  }

  /** Move a thread towards its place. */
  private hang(s: Strand, j: number, ease: number) {
    const { left, right, first, z, bead } = this.place;
    const end = left[1] - bead * 3.2 - j * bead * 0.9;
    const low = Math.min(end - 6, left[1] - first - this.gap * j);
    const near = (a: number, b: number) => (Math.abs(b - a) < 0.05 ? b : a + (b - a) * ease);
    s.hang((left[0] + right[0]) / 2, (right[0] - left[0]) / 2, near(s.end, end), near(s.low, low), z + j * 0.4);
  }

  private clear() {
    this.strands.length = this.leaving.length = 0;
    this.made = 0;
  }

  /** Begin a new thread below the last. */
  private fresh(room?: number): Strand {
    const { place } = this;
    const s = new Strand();
    const before = this.strands.at(-1);
    this.strands.push(s);
    this.hang(s, Math.max(0, this.strands.length - (before ? 2 : 1)), 1);
    // Narrower and narrower; and once there is no more room below, wider again, so that no edge has a step.
    const turn = this.made++ % (2 * this.most - 2);
    const k = Math.min(turn, 2 * this.most - 2 - turn);
    const wide = room ?? (this.small ? Math.max(0.56, 0.93 - 0.022 * k) : Math.max(0.4, 0.92 - 0.036 * k));
    s.room = (s.half * wide) / place.bead;
    if (this.strands.length > this.most) this.leaving.push(this.strands.shift()!);
    return s;
  }

  // -------------------------------------------------------------- stringing

  private string1(b: Small) {
    let s = this.strands.at(-1);
    if (!s || !s.fits(b.size)) s = this.fresh();
    s.put(b, b.run.left);
  }

  /** Make room for a run; its beads still have to come. */
  string(run: Run, strung = false): Small[] {
    const { count } = run;
    this.runs.push(run);
    const out: Small[] = [];
    for (let i = 0; i <= count; i++) {
      const spacer = i === count;
      if (spacer && count < 3) break;
      // Each run swells and thins again, and silver closes it.
      const size = spacer ? 0.44 : count < 3 ? 0.88 : 0.74 + 0.26 * Math.sin((Math.PI * (i + 0.5)) / count);
      const b: Small = {
        kind: spacer ? SILVER : run.kind, size, run, spacer, strand: undefined as unknown as Strand,
        spin: Math.random() * 6.3, s: 0, v: 0, want: 0, glow: 0, state: strung ? 'strung' : 'waiting',
      };
      this.string1(b);
      this.all.push(b);
      out.push(b);
    }
    this.count += count;
    for (const s of new Set(out.map((b) => b.strand))) s.settle(this.place.bead);
    if (strung) {
      this.landed += count;
      for (const s of this.strands) for (const b of s.beads) b.s = b.want;
    }
    return out;
  }

  /** Show a finished necklace, given by its threads or as one long row of runs. */
  show(threads: readonly { room?: number; runs: readonly Run[] }[]) {
    this.reset();
    for (const { room, runs } of threads) {
      const s = room === undefined ? null : this.fresh(room);
      for (const r of runs) {
        // One with a given width ends evenly on both sides.
        if (s && r.left && !s.fits(r.count * 1.86 + 1)) break;
        this.string({ ...r }, true);
      }
    }
    this.gap = this.wish();
    this.strands.forEach((s, j) => this.hang(s, j, 1));
  }

  private reset() {
    this.clear();
    this.runs.length = 0;
    this.all = [];
    this.flights = [];
    this.count = this.landed = 0;
  }

  /** Cut the threads and begin again. */
  cut(falls: boolean) {
    if (falls) {
      const { bead } = this.place;
      this.strands.forEach((s, j) => {
        for (const b of s.beads) {
          if (b.state !== 'strung') continue;
          const p = s.at(b.s);
          this.loose.push({
            kind: b.kind, r: b.size * bead, x: p.x, y: p.y, z: s.z, spin: b.spin,
            vx: (b.s / s.long) * 90 + (Math.random() - 0.5) * 90, vy: Math.random() * 90,
            wait: 0.04 * j + 0.22 * Math.abs(b.s / s.long) + Math.random() * 0.05,
          });
        }
      });
    }
    this.reset();
    this.fresh();
    this.gap = this.wish();
  }

  /** Send a bead on its way from a place in front of the page. */
  launch(bead: Small, x: number, y: number, z: number, r: number, at: number) {
    const a = Math.random() * Math.PI * 2;
    const far = Math.sqrt(Math.random()) * r * 0.62;
    const p = bead.strand.at(bead.s);
    bead.state = 'flying';
    this.flights.push({
      bead, at, z,
      x: x + Math.cos(a) * far,
      y: y + Math.sin(a) * far,
      vx: Math.cos(a) * r * 9,
      vy: Math.sin(a) * r * 9 + r * 7,
      r: this.place.bead * 1.25,
      long: 0.42 + Math.hypot(p.x - x, p.y - y) / 2600 + Math.random() * 0.1,
    });
  }

  // -------------------------------------------------------------- touching

  private last: Small | null = null;

  /** A pointer passes: threads it crosses swing, and the beads it finds are handed back. */
  touch(x0: number, y0: number, x1: number, y1: number): Small[] {
    const out: Small[] = [];
    for (const s of this.strands) {
      const a = s.over(x0);
      const b = s.over(x1);
      if (!a || !b) continue;
      const crossed = y0 - a.y > 0 !== y1 - b.y > 0;
      if (!crossed && Math.abs(y1 - b.y) > this.place.bead * 1.3) continue;
      const bead = s.near(b.s, this.place.bead * 1.6);
      if (crossed) s.kick(b.s, Math.max(-90, Math.min(90, (y1 - y0) * 5)));
      if (!bead || (!crossed && bead.run === this.last?.run)) continue;
      this.last = bead;
      out.push(bead);
    }
    return out;
  }

  /** The runs as they hang, from the left end of the first thread to the right end of the last. */
  read(): { beads: Small[]; run: Run }[] {
    const out: { beads: Small[]; run: Run }[] = [];
    for (const s of this.strands) {
      for (const b of s.beads) {
        if (b.spacer) continue;
        const last = out.at(-1);
        if (last && last.run === b.run && last.beads[0]!.strand === s) last.beads.push(b);
        else out.push({ beads: [b], run: b.run });
      }
    }
    return out;
  }

  // -------------------------------------------------------------- frames

  step(t: number, dt: number, floor: number) {
    const h = Math.min(dt, 1 / 30);
    this.gap += (this.wish() - this.gap) * Math.min(1, h * 5);
    this.strands.forEach((s, j) => {
      this.hang(s, j, 1 - Math.exp(-h * 7));
      s.step(dt);
    });
    for (let i = this.leaving.length - 1; i >= 0; i--) {
      const s = this.leaving[i]!;
      s.here = Math.max(0, s.here - h * 3);
      s.hang(s.x, s.half, s.end + h * 40, s.low + h * 90, s.z);
      s.step(dt);
      if (!s.here) this.leaving.splice(i, 1);
    }
    this.flights = this.flights.filter((f) => {
      if (t < f.at + f.long) return true;
      const { bead: b } = f;
      const side = b.run.left ? -1 : 1;
      b.state = 'strung';
      b.s = this.landing(b);
      b.v = -side * 120;
      if (!b.spacer) this.landed++;
      const p = b.strand.at(b.s);
      b.strand.kick(b.s, -9 * b.size);
      if (!b.spacer) this.onLand?.(b, p.x);
      return false;
    });
    this.loose = this.loose.filter((l) => {
      if ((l.wait -= h) > 0) return true;
      l.vy -= 2700 * h;
      l.x += l.vx * h;
      l.y += l.vy * h;
      l.spin += h * 6;
      return l.y > floor;
    });
  }

  /** A bead comes down a little outside its place and slides in. */
  private landing(b: Small) {
    const side = b.run.left ? -1 : 1;
    const far = Math.min(this.place.bead * 6, Math.max(0, b.strand.long - Math.abs(b.want) - this.place.bead * 2));
    return b.want + side * far;
  }

  draw(beads: Beads, wires: Wires, t: number) {
    const { left, right, bead, z } = this.place;
    const thread = this.small ? 0.55 : 0.8;
    for (const s of this.leaving) s.draw(beads, wires, bead, thread);
    for (const s of this.strands) s.draw(beads, wires, bead, thread);
    for (const f of this.flights) {
      const u = (t - f.at) / f.long;
      if (u < 0) continue;
      const { bead: b } = f;
      const to = b.strand.at(this.landing(b));
      const side = b.run.left ? -1 : 1;
      const u2 = u * u;
      const u3 = u2 * u;
      const h01 = 3 * u2 - 2 * u3;
      const h10 = (u3 - 2 * u2 + u) * f.long;
      const h11 = (u3 - u2) * f.long;
      const x = f.x + (to.x - f.x) * h01 + f.vx * h10 - side * 260 * h11;
      const y = f.y + (to.y - f.y) * h01 + f.vy * h10 - 320 * h11;
      const spin = b.spin + u * 9;
      beads.add(b.kind, x, y, f.z + (b.strand.z - f.z) * h01 + 30 * Math.sin(Math.PI * u), f.r + (b.size * bead - f.r) * u, Math.sin(spin / 2) * 0.8, Math.sin(spin / 2) * 0.6, 0, Math.cos(spin / 2), 0.5 * (1 - u));
    }
    for (const l of this.loose) beads.add(l.kind, l.x, l.y, l.z, l.r, Math.sin(l.spin / 2), 0, 0, Math.cos(l.spin / 2));

    // A bar at each end holds the threads apart; a hook holds the bar.
    const last = this.strands.at(-1);
    if (!last) return;
    const top = this.strands[0]!.end + bead * 0.9;
    const wire = this.small ? 1.3 : 2;
    for (const [nail, x] of [[left, left[0]], [right, right[0]]] as const) {
      wires.add(x, top, z, wire, x, last.end - bead * 0.9, last.z, wire);
      wires.add(nail[0], nail[1], nail[2], wire * 0.5, x, top, z, wire * 0.5);
    }
  }
}

// ---------------------------------------------------------------- made up, and kept

/** What hangs there before anyone has played: the same to the left and to the right. */
export function sample(): { room: number; runs: Run[] }[] {
  const order = [
    [3, 1, 3, 0, 3, 2, 3, 1, 3, 0, 3, 2],
    [0, 3, 2, 3, 1, 3, 0, 3, 2],
    [1, 3, 0, 3, 2, 3, 1],
    [2, 3, 1, 3, 0],
    [3, 0, 3],
  ];
  return order.map((kinds, j) => {
    const runs: Run[] = [];
    kinds.forEach((kind, i) => {
      const count = kind === 3 ? 3 : 7;
      for (const side of i ? [-1, 1] : [0]) {
        runs.push({ kind, count: i ? count : count + 2, note: 9 + side * Math.min(8, i) + (side ? 0 : j % 3), left: side < 0 });
      }
    });
    return { room: [0.86, 0.74, 0.6, 0.44, 0.27][j]!, runs };
  });
}

/** Four letters a run. */
export const write = (runs: readonly Run[]) =>
  runs.map((r) => `${r.kind + (r.left ? 5 : 0)}${r.count.toString(36).padStart(2, '0')}${r.note.toString(36)}`).join('');

export function parse(text: string | null): Run[] | null {
  if (!text || !/^(?:[0-9][0-9a-z]{2}[0-9a-j]){3,}$/.test(text)) return null;
  return text.match(/.{4}/g)!.map((r) => ({ kind: Number(r[0]) % 5, left: Number(r[0]) > 4, count: Math.max(1, parseInt(r.slice(1, 3), 36)), note: parseInt(r[3]!, 36) }));
}
