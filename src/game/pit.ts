/** The pile of beads: hard circles in a frame. Lengths are in page pixels, y up. */

export interface Bead {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Where it was a step ago, and what a knock adds to its speed. */
  wasX: number;
  wasY: number;
  kickX: number;
  kickY: number;
  /** Radius now, and when it has grown. */
  r: number;
  size: number;
  kind: number;
  /** How it lay when it came, and how far it has rolled since. */
  lie: readonly [number, number, number, number];
  roll: number;
  /** Page time at which it comes apart; 0 while it is safe. */
  due: number;
  glow: number;
  /** Who lies next to it: angle and distance, one after the other. */
  readonly beside: number[];
}

/** Centres closer than this many radii count as touching. */
const TOUCH = 2.2;
const STEP = 1 / 120;

/** It lies on its side, so that its holes look away and its face looks out. */
function anyLie(): [number, number, number, number] {
  const a = (Math.random() - 0.5) * 0.65;
  const b = (Math.random() - 0.5) * 0.45;
  const c = Math.random() * Math.PI;
  const [sa, ca, sb, cb, sc, cc] = [Math.sin(a), Math.cos(a), Math.sin(b), Math.cos(b), Math.sin(c), Math.cos(c)];
  // Round its own thread, then out of the plane, then any way in it.
  const [x, y, z, w] = [sa * cb, ca * sb, -sa * sb, ca * cb];
  return [cc * x - sc * y, cc * y + sc * x, cc * z + sc * w, cc * w - sc * z];
}

export class Pit {
  readonly beads: Bead[] = [];
  width = 600;
  height = 700;
  radius = 36;
  /** Two beads met: how hard, from 0 to 1, and where. */
  onKnock?: (strength: number, x: number) => void;
  private hardest = 0;
  private where = 0;
  private rest = 0;
  private readonly grid = new Map<number, Bead[]>();

  add(x: number, y: number, kind: number, size = this.radius): Bead {
    const bead: Bead = {
      x, y, vx: 0, vy: 0, wasX: x, wasY: y, kickX: 0, kickY: 0, r: size * 0.3, size, kind, lie: anyLie(), roll: 0, due: 0, glow: 0, beside: [],
    };
    this.beads.push(bead);
    return bead;
  }

  remove(bead: Bead) {
    const i = this.beads.indexOf(bead);
    if (i >= 0) this.beads.splice(i, 1);
  }

  /** Fit the pile into a frame of another size. */
  resize(width: number, height: number, radius: number) {
    const k = radius / this.radius;
    const w = width / this.width;
    for (const p of this.beads) {
      p.x *= w;
      p.y *= k;
      p.r *= k;
      p.size *= k;
    }
    this.width = width;
    this.height = height;
    this.radius = radius;
  }

  step(dt: number) {
    this.rest = Math.min(this.rest + dt, 0.05);
    this.hardest = 0;
    while (this.rest >= STEP) {
      this.rest -= STEP;
      this.move(STEP);
    }
    this.meet();
    if (this.hardest > 0) this.onKnock?.(Math.min(1, this.hardest / (this.radius * 34)), this.where);
  }

  /** Note who lies next to whom. */
  private meet() {
    for (const p of this.beads) p.beside.length = 0;
    this.sort();
    this.pairs((a, b) => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) / ((a.r + b.r) / 2);
      if (d > 2.7) return;
      const angle = Math.atan2(dy, dx);
      a.beside.push(angle, d);
      b.beside.push(angle + Math.PI, d);
    });
  }

  private sort() {
    const cell = this.radius * 2.6;
    this.grid.clear();
    // From the bottom up, so that what carries is settled before what it carries.
    this.beads.sort((a, b) => a.y - b.y);
    for (const p of this.beads) {
      const key = Math.floor(p.x / cell) + 4096 * Math.floor(p.y / cell);
      const list = this.grid.get(key);
      if (list) list.push(p);
      else this.grid.set(key, [p]);
    }
  }

  /** Every pair that may touch, once. */
  private pairs(visit: (a: Bead, b: Bead) => void) {
    for (const [key, list] of this.grid) {
      for (let k = 0; k < list.length; k++) {
        const a = list[k]!;
        for (let m = k + 1; m < list.length; m++) visit(a, list[m]!);
        for (const d of [1, 4095, 4096, 4097]) {
          const other = this.grid.get(key + d);
          if (other) for (const b of other) visit(a, b);
        }
      }
    }
  }

  /** Hard things bounce a little when they meet fast. */
  private knock(p: Bead, nx: number, ny: number, speed: number) {
    if (speed < this.radius * 7) return;
    p.kickX += nx * speed * 0.17;
    p.kickY += ny * speed * 0.17;
    if (speed > this.hardest) [this.hardest, this.where] = [speed, p.x];
  }

  private move(h: number) {
    const { beads, width } = this;
    const fall = this.radius * 78;
    for (const p of beads) {
      p.r += (p.size - p.r) * Math.min(1, h * 9);
      p.vy -= fall * h;
      p.wasX = p.x;
      p.wasY = p.y;
      p.x += p.vx * h;
      p.y += p.vy * h;
      p.kickX = p.kickY = 0;
    }
    this.sort();
    for (let k = 0; k < 12; k++) {
      this.pairs((a, b) => {
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const want = a.r + b.r;
        const d2 = dx * dx + dy * dy;
        if (d2 >= want * want) return;
        const d = Math.sqrt(d2) || 1e-3;
        if (!k) {
          const nx = dx / d;
          const ny = dy / d;
          const speed = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          this.knock(a, -nx, -ny, speed);
          this.knock(b, nx, ny, speed);
        }
        const push = ((want - d) / d) * 0.42;
        a.x -= dx * push;
        a.y -= dy * push;
        b.x += dx * push;
        b.y += dy * push;
      });
      for (const p of beads) {
        const { r } = p;
        if (p.x < r) {
          if (!k) this.knock(p, 1, 0, -p.vx);
          p.x = r;
        } else if (p.x > width - r) {
          if (!k) this.knock(p, -1, 0, p.vx);
          p.x = width - r;
        }
        if (p.y < r) {
          if (!k) this.knock(p, 0, 1, -p.vy);
          p.y = r;
          p.x += (p.wasX - p.x) * 0.03;
        }
      }
    }
    const top = this.radius * 55;
    for (const p of beads) {
      p.vx = Math.max(-top, Math.min(top, (p.x - p.wasX) / h + p.kickX)) * (1 - 1.5 * h);
      p.vy = Math.max(-top, Math.min(top, (p.y - p.wasY) / h + p.kickY)) * (1 - 0.6 * h);
      p.roll -= (p.vx * h) / p.r;
    }
  }

  /** The bead at a point, or a near one if `reach` allows. */
  at(x: number, y: number, reach = 1): Bead | null {
    let best: Bead | null = null;
    let near = Infinity;
    for (const p of this.beads) {
      if (p.due) continue;
      const d = Math.hypot(p.x - x, p.y - y) / p.r;
      if (d < near && d < reach) {
        near = d;
        best = p;
      }
    }
    return best;
  }

  /** The others within reach, nearest first. */
  within(p: Bead, reach: number): Bead[] {
    return this.beads
      .filter((q) => q !== p && !q.due && Math.hypot(q.x - p.x, q.y - p.y) < reach)
      .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y));
  }

  /** All of one stone that touch, nearest first. */
  gathering(from: Bead): Bead[] {
    const out = [from];
    const seen = new Set(out);
    for (let i = 0; i < out.length; i++) {
      const p = out[i]!;
      for (const q of this.within(p, (p.r + this.radius * 1.2) * TOUCH)) {
        if (seen.has(q) || q.kind !== from.kind) continue;
        if (Math.hypot(q.x - p.x, q.y - p.y) > (p.r + q.r) * (TOUCH / 2)) continue;
        seen.add(q);
        out.push(q);
      }
    }
    return out;
  }

  /** The next one from `p` in a direction, for the arrow keys. */
  toward(p: Bead, dx: number, dy: number): Bead {
    let best = p;
    let cost = Infinity;
    for (const q of this.beads) {
      if (q === p || q.due) continue;
      const along = (q.x - p.x) * dx + (q.y - p.y) * dy;
      const off = Math.abs((q.x - p.x) * dy - (q.y - p.y) * dx);
      if (along < p.r * 0.5 || off > along * 1.6) continue;
      const c = along + off * 1.8;
      if (c < cost) {
        cost = c;
        best = q;
      }
    }
    return best;
  }

  /** A hand pushing through the pile. */
  stir(x: number, y: number, vx: number, vy: number, reach: number) {
    for (const p of this.beads) {
      const w = 1 - Math.hypot(p.x - x, p.y - y) / (reach + p.r);
      if (w <= 0) continue;
      p.vx += vx * w;
      p.vy += vy * w;
    }
  }

  /** The shove others get when one comes apart. */
  shove(from: Bead, strength: number) {
    const reach = from.size * 4.2;
    for (const p of this.beads) {
      if (p === from) continue;
      const dx = p.x - from.x;
      const dy = p.y - from.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d > reach) continue;
      const w = (1 - d / reach) * strength;
      p.vx += (dx / d) * w;
      p.vy += (dy / d) * w + w * 0.35;
    }
  }
}
