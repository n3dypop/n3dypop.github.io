import * as THREE from 'three';
import { Figure, loadCast } from '../gl/cast';
import { Chain, drape, type P3 } from '../gl/chain';
import { light } from '../gl/light';
import { silverMesh } from '../gl/silver';
import { Studs } from '../gl/studs';
import { MOVES, type Move } from './moves';
import { GEMS, type GemName } from './gems';
import { type Name } from './name';
import { isSmall, type Box, type Scene } from './scene';

type Size = 'small' | 'large' | 'moon';

export interface Item {
  figure: string;
  gem: GemName;
  size: Size;
  charm?: Figure;
  move?: Move;
  loading: boolean;
  ring: THREE.Mesh;
  /** The part of the page it may fill. */
  box: Box;
  /** How far below the nails it hangs. */
  drop: number;
  /** Joint of the chain it hangs from. */
  at: number;
  /** Pixels for a unit where it hangs, and as it is drawn now. */
  scale: number;
  drawn: number;
  /** Where its top is while nothing sways: on the chain, in the hand or on the way. */
  home: THREE.Vector3;
  /** Where across the page its top is seen. */
  x: number;
  angle: number;
  speed: number;
  turn: number;
  turnSpeed: number;
  /** Where a pointer turns it to. */
  wantTurn: number;
  /** 0..1 while a pointer is on it. */
  held: number;
  shine: number;
  phase: number;
}

/** A charm that has left the chain. */
export interface Hold {
  it: Item;
  /** How far it has come: 0 on the chain, 1 in the hand. */
  k: number;
  /** Where its top is then, and how large it is. */
  x: number;
  y: number;
  scale: number;
}

/** Pixels for a unit, at most. */
const LARGEST: Record<Size, number> = { small: 8.8, large: 21, moon: 17 };

/** Hand-set sizes: some shapes read larger than they measure. */
const LOOKS: Record<string, number> = {
  casebmc: 0.95,
  'casebmc-server': 0.94,
  charart: 0.96,
  cableloom: 1.02,
  vault: 1.04,
  matea: 1.02,
};

/** How deep each of the small ones hangs, over and over. */
const DROPS = [70, 104, 82, 98, 66, 88, 112, 76];

const RING = { R: 8.6, wire: 1.75 };

/**
 * The chain. It starts at the top left, carries the name, runs back and forth
 * over the works, across the game and down to the moon at the end.
 */
export class Line {
  readonly chain: Chain;
  readonly items: Item[] = [];
  private readonly group = new THREE.Group();
  private readonly studs = new Studs();
  private readonly ringShape = new THREE.TorusGeometry(RING.R, RING.wire, 10, 36);
  private readonly v = new THREE.Vector3();
  private readonly w = new THREE.Vector3();
  /** The two nails the necklace of the game hangs from. */
  readonly rail = { left: [0, 0, 0] as P3, right: [0, 0, 0] as P3, sag: 0 };
  /** The two nails round the moon, and how deep there is room below them. */
  readonly neck = { left: [0, 0, 0] as P3, right: [0, 0, 0] as P3, low: 0 };
  hold: Hold | null = null;
  /** The charm a pointer is on, and where on it the pointer last found it, in its own units. */
  private grip: { it: Item; pointer: number; x: number; y: number } | null = null;
  onLoad?: (item: Item) => void;

  constructor(private readonly scene: Scene) {
    this.chain = new Chain(scene.quality.bends, scene.quality.sides);
    scene.stage.scene.add(this.chain.mesh, this.studs.mesh, this.group);
  }

  /** One of everything that is not read from a file. */
  get meshes(): THREE.Object3D[] {
    return [this.chain.mesh, this.studs.mesh, this.items[0]!.ring];
  }

  add(figure: string, gem: GemName, size: Size): Item {
    const ring = silverMesh(this.ringShape);
    ring.visible = false;
    this.group.add(ring);
    const i = this.items.length;
    const item: Item = {
      figure, gem, size, loading: false, ring, box: { x: 0, top: 0, width: 0, height: 0 }, drop: 0, at: 0, scale: 1, drawn: 1, home: new THREE.Vector3(), x: 0,
      angle: 0, speed: 0, turn: 0, turnSpeed: 0, wantTurn: 0, held: 0, shine: 0, phase: i * 1.7,
    };
    this.items.push(item);
    return item;
  }

  /** Work out where the chain runs. `rows` are the items as they are laid out on the page. */
  layout(name: Name, nameBox: Box, rows: Item[][], field: Box, moon: Item) {
    const { width: W } = this.scene;
    const small = isSmall(this.scene);
    const pitch = small ? 18 : 25;
    this.chain.shape(small ? 1.15 : 1.5, small ? 2.9 : 3.9);
    const inset = small ? 13 : Math.max(24, Math.min(48, W * 0.03));
    const L = inset;
    const R = W - inset;

    const points: P3[] = [];
    const pins: number[] = [];
    const gaps: number[] = [];
    const nails: P3[] = [];
    const go = (to: P3, slack = 0, step = pitch) => points.push(...drape(points.at(-1)!, to, slack, step).slice(1));
    /** So many links, evenly. */
    const links = (to: P3, n: number, slack = 0) => {
      const from = points.at(-1)!;
      go(to, slack, Math.hypot(to[0] - from[0], to[1] - from[1]) / n);
    };
    const nail = (at: P3, travel: (to: P3) => void = go) => {
      if (points.length) travel(at);
      else points.push(at);
      pins.push(points.length - 1);
      nails.push([at[0], at[1], small ? 4.6 : 6]);
    };

    // The loose end, up to the first nail, and the name.
    const lines = name.layout(nameBox, L + (small ? 4 : 18), R - (small ? 0 : 10));
    const head = lines[0]!.nails[0];
    points.push([head[0], head[1] - pitch * (small ? 3 : 4), 0]);
    lines.forEach(({ nails: [left, right], spots, row }, r) => {
      const back = r % 2 === 1;
      const order = row.map((letter, k) => ({ letter: name.letters[letter]!, spot: spots[k]! }));
      if (back) order.reverse();
      nail(back ? right : left);
      order.forEach(({ letter, spot }, k) => {
        const [enter, leave] = back ? [spot.right, spot.left] : [spot.left, spot.right];
        const from = points.at(-1)!;
        const far = Math.hypot(enter[0] - from[0], enter[1] - from[1]);
        // The links at a letter stand on edge, for its eyes lie flat: joints of letters are even.
        let n = k ? (small ? 1 : 3) : Math.max(1, Math.round(far / pitch));
        if ((points.length - 1 + n) % 2) n++;
        links(enter, n);
        gaps.push(points.length - 1);
        const i = points.length - 1;
        points.push(leave);
        [letter.left, letter.right] = back ? [i + 1, i] : [i, i + 1];
      });
      nail(back ? left : right);
    });
    let side = lines.length % 2 ? 1 : -1;

    // Back and forth over the works.
    let count = 0;
    for (const row of rows) {
      const y = -(row[0]!.box.top + 6);
      nail([side > 0 ? R : L, y, 0]);
      const order = [...row].sort((a, b) => side * (b.box.x - a.box.x));
      // Beside a large one the chain runs level, above its screen.
      const beside = (it: Item, way: number) => {
        const x = it.box.x + (way > 0 ? it.box.width + 14 : -14);
        if (it.size === 'large' && x > L + 60 && x < R - 60) nail([x, y, 0]);
      };
      order.forEach((it, k) => {
        it.drop = (it.size === 'large' ? 122 : DROPS[count++ % DROPS.length]!) * (small ? 0.62 : 1);
        this.fit(it);
        beside(it, side);
        this.hang(it, go, points);
        beside(it, -side);
        const next = order[k + 1];
        nail([next ? (it.box.x + it.box.width / 2 + next.box.x + next.box.width / 2) / 2 : side > 0 ? L : R, y, 0]);
      });
      side = -side;
    }

    // Over the game, as the first strand of the necklace.
    const fy = -(field.top + (small ? 118 : 74));
    const room = small ? 0 : Math.max(0, (W - 1240) / 2);
    const near: P3 = [side > 0 ? R - room : L + room, fy, 0];
    const over: P3 = [side > 0 ? L + room : R - room, fy, 0];
    if (room) nail([side > 0 ? R : L, fy + 90, 0]);
    nail(near);
    const sag = small ? 22 : 40;
    nail(over, (to) => go(to, sag));
    side = -side;
    Object.assign(this.rail, side > 0 ? { left: near, right: over, sag } : { left: over, right: near, sag });

    // And down to the moon.
    const { box } = moon;
    const cx = box.x + box.width / 2;
    const reach = Math.min(box.width * 0.5, small ? 118 : 210);
    const my = -(box.top + 8);
    nail([side > 0 ? R : L, Math.min(-(field.top + field.height + 60), my + (small ? 40 : 90)), 0]);
    nail([cx + side * reach, my, 0], (to) => go(to, small ? 8 : 26));
    moon.drop = small ? 62 : 96;
    this.fit(moon);
    this.hang(moon, go, points);
    nail([cx - side * reach, my, 0]);
    // The other loose end, resting against the necklace on the same nail.
    go([cx - side * (reach + (small ? 7 : 10)), my - pitch * 3, 0]);

    Object.assign(this.neck, { left: [cx - reach, my, 0], right: [cx + reach, my, 0], low: -(box.top + box.height - (small ? 12 : 20)) });

    this.chain.lay(points, pins, gaps);
    this.studs.put(nails, small ? 6.2 : 8.6);
  }

  /** Down to where a charm hangs. */
  private hang(it: Item, go: (to: P3, slack?: number) => void, points: P3[]) {
    go([it.box.x + it.box.width / 2, -(it.box.top + 6) - it.drop, this.depth(it)], 3);
    it.at = points.length - 1;
  }

  /** How far a charm keeps from the wall. */
  private depth(it: Item) {
    if (!it.charm) return 0;
    const back = it.move?.deep ?? -it.charm.lo[2];
    return Math.max(0, light.uWallZ.value + 8 + back * it.scale);
  }

  /** Size a charm for its place. */
  private fit(it: Item) {
    if (!it.charm) return;
    const { lo, hi } = it.charm;
    const small = isSmall(this.scene);
    const w = Math.max(-lo[0], hi[0]) * 2;
    const largest = LARGEST[it.size] * (small ? 0.76 : 1);
    it.scale = Math.min((it.box.width * 0.86) / w, (it.box.height - it.drop - (small ? 34 : 44)) / -lo[1], largest) * (LOOKS[it.figure] ?? 1);
  }

  load(it: Item) {
    if (it.loading) return;
    it.loading = true;
    void loadCast(it.figure).then((cast) => {
      it.charm = new Figure(cast, GEMS[it.gem]);
      it.move = MOVES[it.figure]?.(it.charm);
      this.group.add(it.charm.root);
      it.turn = -0.5;
      this.onLoad?.(it);
    });
  }

  step(dt: number, time: number, top: number, bottom: number, scrolled: number) {
    const { still, stage } = this.scene;
    const [a, b] = this.range(top - 160, bottom + 160);
    this.chain.step(still ? 0 : dt, a, b);
    this.chain.window(a, b);
    // With one charm in the hand, the others have gone into the dark.
    const alone = light.uAway.value >= 1;
    this.studs.mesh.visible = !alone;
    if (alone) this.chain.mesh.visible = false;
    const eye = stage.camera.position;
    let front = 130;
    const h = Math.min(dt, 1 / 30);
    for (const it of this.items) {
      const { box } = it;
      if (box.top < bottom + 900 && box.top + box.height > top - 500) this.load(it);
      const c = it.charm;
      if (!c) continue;
      const hold = this.hold?.it === it ? this.hold : null;
      const seen = !!hold || (!alone && box.top - 60 < bottom && box.top + box.height + 120 > top);
      c.root.visible = seen;
      it.ring.visible = seen && !alone;
      if (!seen) continue;
      if (!still) {
        // A pendulum on a ring, which also lets it turn.
        const gust = Math.sin(time * 0.7 + it.phase) * 0.05 + Math.sin(time * 1.13 + it.phase * 2.3) * 0.03;
        it.speed += (-15 * it.angle - 0.8 * it.speed + gust + scrolled * 0.00042 * Math.sin(it.phase * 5)) * h;
        it.angle += it.speed * h;
        const idle = Math.sin(time * 0.37 + it.phase) * 0.2 + Math.sin(time * 0.23 + it.phase * 3) * 0.1;
        it.turnSpeed += ((idle + it.wantTurn - it.turn) * 9 - it.turnSpeed * 1.5 + scrolled * 0.0011 * Math.cos(it.phase * 3)) * h;
        it.turn += it.turnSpeed * h;
        it.shine *= Math.exp(-h * 2.6);
      } else it.turn = -0.16;
      it.held += ((it.wantTurn ? 1 : 0) - it.held) * Math.min(1, h * 6);
      this.chain.at(it.at, this.v);
      const [touch, wide] = c.hang;
      const s = (isSmall(this.scene) ? 0.76 : 1) * wide;
      const R = RING.R * s;
      const wire = RING.wire * s;
      it.ring.scale.setScalar(s);
      it.ring.position.set(this.v.x + Math.sin(it.angle) * R, this.v.y - (R - wire), this.v.z);
      it.ring.rotation.set(0, 1.2 + it.turn * 0.3, it.angle);
      const below = 2 * (R - wire) + touch * it.scale;
      const at = c.root.position.set(this.v.x + Math.sin(it.angle) * 2 * R, this.v.y - below, this.v.z);
      const home = it.home.fromArray(this.chain.rest, it.at * 4);
      home.y -= below;
      it.drawn = it.scale;
      let turned = 0;
      if (hold) {
        const { k, x, y, scale } = hold;
        it.drawn += (scale - it.scale) * k;
        this.w.set(x, y, light.uWallZ.value + 14 + (it.move?.deep ?? -c.lo[2]) * it.drawn);
        at.lerp(this.w, k);
        home.lerp(this.w, k);
        // A little from the side, where silver shows more.
        turned = 0.3 * k;
      }
      c.root.scale.setScalar(it.drawn);
      c.root.rotation.set(0, it.turn + turned, it.angle);
      c.shine = it.shine;
      it.move?.step(still ? 0 : h, time, it);
      // Whatever turns back stays clear of the wall. The charm comes towards the eye for that, and so keeps its place on the page.
      const [back, fore] = c.reach();
      const need = Math.max(0, light.uWallZ.value + 6 - back);
      front = Math.max(front, fore + need);
      if (need) {
        const { x, y } = at;
        const part = need / (eye.z - at.z);
        at.lerp(eye, part);
        const level = c.liquid?.uniforms.uLevel.value;
        level?.set(level.x + at.x - x, level.y + at.y - y, level.z, level.w);
        // What it hangs from comes along, or their shadows would part.
        const hung = part * (1 - (hold?.k ?? 0));
        it.ring.position.lerp(eye, hung);
        this.chain.raise(it.at, eye, hung);
      }
      it.x = eye.x + ((at.x - eye.x) * eye.z) / (eye.z - at.z);
    }
    // In steps, so that shadows keep still.
    stage.front = Math.ceil(front / 65) * 65;
  }

  /** Joints between two page heights. */
  private range(top: number, bottom: number): [number, number] {
    const { rest, count } = this.chain;
    let a = 0;
    let b = count - 1;
    while (a < count - 1 && -rest[a * 4 + 1]! < top) a++;
    while (b > 0 && -rest[b * 4 + 1]! > bottom) b--;
    return [Math.min(a, b), Math.max(a, b)];
  }

  /** The charms a pointer can get at. */
  private get open(): Item[] {
    return (this.hold ? [this.hold.it] : this.items).filter(({ charm }) => charm?.root.visible);
  }

  /** The charm at a place on the page: the one that is seen there, or else the one that is seen nearest. */
  private near(x: number, y: number) {
    const eye = this.scene.stage.camera.position;
    let best: { it: Item | null; off: number; front: number } = { it: null, off: Infinity, front: 0 };
    for (const it of this.open) {
      const { off, front } = it.charm!.near(x, y, eye, it.home);
      if (off < best.off || (off === best.off && front > best.front)) best = { it, off, front };
    }
    return best;
  }

  /** Whether a place is less than 20 px from where the pointer last found its charm. The beat of a heart does not count, no more than a sway. */
  private close(x: number, y: number): boolean {
    const { grip } = this;
    if (!grip || !this.open.includes(grip.it)) return false;
    const { home, drawn } = grip.it;
    return Math.hypot(x - home.x - grip.x * drawn, y - home.y - grip.y * drawn) < 20;
  }

  /**
   * The charm a pointer is on, and the one that is found there anyway. It may turn or swing out from under the pointer,
   * and keeps it all the same until the pointer itself moves away, or gets to where another one is seen.
   */
  on(pointer: number, x: number, y: number): { it: Item | null; found: Item | null } {
    const { it: found, off } = this.near(x, y);
    const { grip } = this;
    const kept = off && grip?.pointer === pointer && this.close(x, y);
    return { it: kept ? grip.it : found, found };
  }

  /** A pointer is at this place, and moves across at this speed. It turns the charm it is on, and lets go of all others. */
  touch(pointer: number, x: number, y: number, vx = 0): Item | null {
    const { it, found } = this.on(pointer, x, y);
    this.leave(it);
    if (!it) return null;
    if (it === found) this.grip = { it, pointer, x: (x - it.home.x) / it.drawn, y: (y - it.home.y) / it.drawn };
    this.brush(it, x, vx);
    return it;
  }

  /** Whether a pointer that keeps still has kept its charm, too. That may have gone into the hand or out of it, or along with the page. */
  keeps(x: number, y: number): boolean {
    const { grip } = this;
    if (!grip || this.close(x, y)) return true;
    // Another one that has come there is not touched by that.
    if (this.on(grip.pointer, x, y).it !== grip.it) return false;
    this.touch(grip.pointer, x, y);
    return true;
  }

  private brush(it: Item, x: number, vx: number) {
    const { lo, hi } = it.charm!;
    const off = (x - it.x) / (Math.max(-lo[0], hi[0]) * it.drawn);
    it.speed = THREE.MathUtils.clamp(it.speed + vx * 0.0009, -2.2, 2.2);
    it.wantTurn = THREE.MathUtils.clamp(off * (this.hold ? 0.8 : 0.5), -0.8, 0.8) || 0.01;
  }

  /** The pointer is on none of them, or on this one only. */
  leave(except: Item | null = null) {
    if (!except) this.grip = null;
    for (const it of this.items) if (it !== except) it.wantTurn = 0;
  }

  /** A finger taps it. */
  strike(it: Item, x: number) {
    if (!it.charm) return;
    const off = THREE.MathUtils.clamp((x - it.x) / (it.drawn * 8), -1, 1);
    it.speed = THREE.MathUtils.clamp(it.speed - off * 0.9 - 0.25 * Math.sign(off || 1), -2.4, 2.4);
    it.turnSpeed = THREE.MathUtils.clamp(it.turnSpeed + (off || 0.4) * 5, -8, 8);
    it.shine = 0.5;
    it.move?.strike?.();
    if (!this.hold) this.chain.pluck(it.at, 0, -190, 0, 2);
  }

  /** The joint of the chain a stroke of the pointer crosses. */
  cross(x0: number, y0: number, x1: number, y1: number): number | null {
    const { count, rest } = this.chain;
    const lowest = Math.min(y0, y1) - 40;
    const highest = Math.max(y0, y1) + 40;
    for (let i = 1; i < count; i++) {
      const ay = rest[i * 4 + 1]!;
      if (ay < lowest || ay > highest || rest[(i - 1) * 4 + 3]) continue;
      this.chain.at(i - 1, this.v);
      this.chain.at(i, this.w);
      const d1 = (this.v.x - x0) * (y1 - y0) - (this.v.y - y0) * (x1 - x0);
      const d2 = (this.w.x - x0) * (y1 - y0) - (this.w.y - y0) * (x1 - x0);
      if (d1 > 0 === d2 > 0) continue;
      const e1 = (x0 - this.v.x) * (this.w.y - this.v.y) - (y0 - this.v.y) * (this.w.x - this.v.x);
      const e2 = (x1 - this.v.x) * (this.w.y - this.v.y) - (y1 - this.v.y) * (this.w.x - this.v.x);
      if (e1 > 0 === e2 > 0) continue;
      return i;
    }
    return null;
  }
}
