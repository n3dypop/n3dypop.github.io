import type { Beads } from '../gl/beads';
import type { Wires } from '../gl/wires';

/** What one touch gave: so many small beads of a stone, and the note they began on. */
export interface Run {
  kind: number;
  count: number;
  /** Place in the scale. */
  note: number;
  /** Strung on from the left, or from the right. */
  left: boolean;
}

/** A small bead, on a thread or on its way there. */
export interface Small {
  kind: number;
  /** Radius, as a part of the widest. */
  size: number;
  run: Run;
  /** The silver one that closes a run; it does not count. */
  spacer: boolean;
  strand: Strand;
  /** Its turn round the thread. */
  spin: number;
  /** Place along the thread from its middle, its speed, and where it belongs. */
  s: number;
  v: number;
  want: number;
  glow: number;
  state: 'waiting' | 'flying' | 'strung';
}

export interface Spot {
  x: number;
  y: number;
  /** Slope of the thread there, as an angle. */
  turn: number;
}

/** Ways a thread can swing at once. */
const MODES = 5;
/** Beads sit this close. */
const CLOSE = 0.985;

/** The radius of the curve at the lowest point of a chain that hangs `sag` deep between two nails. */
function bendOf(half: number, sag: number) {
  const want = Math.max(sag / half, 0.005);
  let q = 2 * want;
  for (let i = 0; i < 14; i++) {
    const ch = Math.cosh(q);
    q -= ((ch - 1) / q - want) / ((q * Math.sinh(q) - ch + 1) / (q * q));
  }
  return half / q;
}

/** One thread with its beads, hanging as a chain does. */
export class Strand {
  readonly beads: Small[] = [];
  /** Half the length its beads take, in radii of the widest. */
  taken = 0;
  /** The same, when no more fit. */
  room = Infinity;
  x = 0;
  half = 100;
  /** Height of its ends and of its lowest point. */
  end = 0;
  low = -10;
  z = 0;
  /** 1 while it hangs; on its way to 0 it fades. */
  here = 1;
  private bend = 1;
  /** Half the length of the thread. */
  long = 100;
  private readonly wave = new Float32Array(MODES);
  private readonly speed = new Float32Array(MODES);
  private calm = true;
  private readonly spot: Spot = { x: 0, y: 0, turn: 0 };
  private readonly next: Spot = { x: 0, y: 0, turn: 0 };

  hang(x: number, half: number, end: number, low: number, z: number) {
    if (x === this.x && half === this.half && end === this.end && low === this.low && z === this.z) return;
    Object.assign(this, { x, half, end, low, z });
    this.bend = bendOf(half, end - low);
    this.long = this.bend * Math.sinh(half / this.bend);
  }

  /** The point `s` along the thread from its middle. */
  at(s: number, out: Spot = this.spot): Spot {
    const a = this.bend;
    const root = Math.hypot(a, s);
    out.x = this.x + a * Math.asinh(s / a);
    out.y = this.low + root - a;
    out.turn = Math.atan2(s, a);
    if (!this.calm) {
      const t = ((s / this.long + 1) * Math.PI) / 2;
      let w = 0;
      for (let k = 0; k < MODES; k++) w += this.wave[k]! * Math.sin(t * (k + 1));
      out.x -= (s / root) * w;
      out.y += (a / root) * w;
    }
    return out;
  }

  /** Height of the thread at a page position, and how far along that is. */
  over(x: number): { y: number; s: number } | null {
    if (Math.abs(x - this.x) > this.half) return null;
    const q = (x - this.x) / this.bend;
    return { y: this.low + this.bend * (Math.cosh(q) - 1), s: this.bend * Math.sinh(q) };
  }

  fits(size: number) {
    return this.taken + size * CLOSE <= this.room;
  }

  put(bead: Small, left: boolean) {
    if (left) this.beads.unshift(bead);
    else this.beads.push(bead);
    bead.strand = this;
    this.taken += bead.size * CLOSE;
  }

  /** Where everyone belongs: side by side round the middle. */
  settle(widest: number) {
    let s = -this.taken * widest;
    for (const b of this.beads) {
      const r = b.size * widest * CLOSE;
      b.want = s + r;
      s += r * 2;
      if (b.state !== 'strung') b.s = b.want;
    }
  }

  kick(s: number, push: number) {
    const t = ((s / this.long + 1) * Math.PI) / 2;
    for (let k = 0; k < MODES; k++) this.speed[k]! += (push * Math.sin(t * (k + 1))) / Math.sqrt(k + 1);
    this.calm = false;
  }

  step(dt: number) {
    const h = Math.min(dt, 1 / 30);
    if (!this.calm) {
      let stir = 0;
      for (let k = 0; k < MODES; k++) {
        const w = 9 * (k + 1) ** 0.9;
        this.speed[k]! += (-w * w * this.wave[k]! - (2 + 0.8 * k) * this.speed[k]!) * h;
        this.wave[k]! += this.speed[k]! * h;
        stir += Math.abs(this.wave[k]!) + Math.abs(this.speed[k]!) * 0.05;
      }
      if (stir < 0.02) {
        this.calm = true;
        this.wave.fill(0);
        this.speed.fill(0);
      }
    }
    for (const b of this.beads) {
      if (b.glow > 0) b.glow = Math.max(0, b.glow - h * 2.4);
      if (b.state !== 'strung' || (b.s === b.want && !b.v)) continue;
      b.v += ((b.want - b.s) * 210 - b.v * 25) * h;
      b.s += b.v * h;
      b.spin += b.v * h * 0.12;
      if (Math.abs(b.want - b.s) < 0.02 && Math.abs(b.v) < 0.4) {
        b.s = b.want;
        b.v = 0;
      }
    }
  }

  /** The strung bead nearest to a place on the thread. */
  near(s: number, reach: number): Small | null {
    let best: Small | null = null;
    for (const b of this.beads) {
      if (b.state !== 'strung' || b.spacer) continue;
      const d = Math.abs(b.s - s);
      if (d < reach) [best, reach] = [b, d];
    }
    return best;
  }

  draw(beads: Beads, wires: Wires, widest: number, thread: number) {
    const { here, long, spot, next, z } = this;
    // The thread shows where no beads are.
    let from = Infinity;
    let to = -Infinity;
    for (const b of this.beads) {
      if (b.state !== 'strung') continue;
      from = Math.min(from, b.s);
      to = Math.max(to, b.s);
      const p = this.at(b.s);
      const cz = Math.cos(p.turn / 2);
      const sz = Math.sin(p.turn / 2);
      const cx = Math.cos(b.spin / 2);
      const sx = Math.sin(b.spin / 2);
      beads.add(b.kind, p.x, p.y, z, b.size * widest * here, cz * sx, sz * sx, sz * cx, cz * cx, Math.min(1, b.glow));
      beads.beside(p.turn, 0.8);
      beads.beside(p.turn + Math.PI, 0.8);
    }
    if (from > to) [from, to] = [0, 0];
    const line = (a: number, b: number) => {
      const n = Math.max(1, Math.ceil(Math.abs(b - a) / 40));
      this.at(a, spot);
      for (let i = 1; i <= n; i++) {
        this.at(a + ((b - a) * i) / n, next);
        wires.add(spot.x, spot.y, z, thread * here, next.x, next.y, z, thread * here);
        Object.assign(spot, next);
      }
    };
    line(-long, from);
    line(to, long);
  }
}
