import * as THREE from 'three';
import { Figure, loadCast, type CastPart } from '../gl/cast';
import { light, smooth } from '../gl/light';
import type { P3 } from '../gl/chain';
import type { Line } from './line';
import { GEMS } from './gems';
import { isSmall, type Box, type Scene } from './scene';

const WORD = [...'n3dypop'];
/** Eye to eye, in units of the letters; the file has them too, but the page is laid out first. */
const WIDE: Record<string, number> = { n: 12.3, 3: 8.9, d: 12.2, y: 12.3, p: 12.2, o: 11.5 };
/** Chain between two letters. */
const GAP = 4.1;

interface Letter {
  ch: string;
  figure?: Figure;
  /** Joints of the chain that hold its left and its right eye. */
  left: number;
  right: number;
  /** How far it swings out from the wall, and how fast. */
  out: number;
  speed: number;
  /** Seconds until it is let go. */
  wait: number;
  dull: number;
  shine: number;
}

export interface Spot {
  left: P3;
  right: P3;
}

/** The name: seven cast letters strung on the chain. */
export class Name {
  readonly group = new THREE.Group();
  readonly letters: Letter[];
  unit = 10;
  /** Which letters share a line. */
  rows: number[][] = [[0, 1, 2, 3, 4, 5, 6]];
  /** The letters are on the wall for the first time. */
  onHang?: () => void;
  readonly loaded: Promise<void>;
  private ready = false;
  private hung = false;
  private readonly a = new THREE.Vector3();
  private readonly b = new THREE.Vector3();
  private box: Box = { x: 0, top: 0, width: 0, height: 0 };

  constructor(private readonly scene: Scene) {
    scene.stage.scene.add(this.group);
    this.letters = WORD.map((ch, i) => ({ ch, left: 0, right: 0, out: scene.still ? 0 : 1.5, speed: 0, wait: 0.25 + i * 0.11, dull: scene.still ? 0 : 1, shine: 0 }));
    this.loaded = loadCast('name').then((cast) => {
      for (const l of this.letters) {
        const part: CastPart = cast.parts.find((p) => p.name === l.ch)!;
        l.figure = new Figure({ ...cast, parts: [{ ...part, name: 'body', pivot: [0, 0, 0] }] }, GEMS.documents);
        l.figure.root.rotation.order = 'ZXY';
        this.group.add(l.figure.root);
      }
      this.ready = true;
    });
  }

  /** Where the eyes of the letters rest, line by line, for the chain to pass through. */
  layout(box: Box, from: number, to: number): { nails: [P3, P3]; spots: Spot[]; row: number[] }[] {
    this.box = box;
    const small = isSmall(this.scene);
    this.rows = small ? [[0, 1, 2, 3], [4, 5, 6]] : [[0, 1, 2, 3, 4, 5, 6]];
    const lead = small ? 26 : Math.max(46, (to - from) * 0.055);
    const units = (row: number[]) => row.reduce((sum, i) => sum + WIDE[WORD[i]!]!, 0) + (row.length - 1) * GAP;
    const widest = Math.max(...this.rows.map(units));
    // Ascender to descender is about 21 units.
    this.unit = Math.min((to - from - lead * 2) / widest, box.height / (this.rows.length * 23 + 2), 17);
    const step = box.height / this.rows.length;
    return this.rows.map((row, r) => {
      const wide = units(row) * this.unit;
      const y = -(box.top + step * r + this.unit * (small ? 9.5 : 8.5));
      const sag = small ? 14 : Math.min(74, (to - from) * 0.042);
      const at = (x: number): P3 => {
        const t = (x - from) / (to - from);
        return [x, y - sag * 4 * t * (1 - t), 0];
      };
      let x = (from + to) / 2 - wide / 2;
      const spots = row.map((i) => {
        const w = WIDE[WORD[i]!]! * this.unit;
        const spot = { left: at(x), right: at(x + w) };
        x += w + GAP * this.unit;
        return spot;
      });
      return { nails: [at(from), at(to)], spots, row };
    });
  }

  /** The letter under a point of the page. */
  find(x: number, y: number): number | null {
    for (let i = 0; i < this.letters.length; i++) {
      const p = this.letters[i]!.figure?.root;
      if (!p?.visible) continue;
      const w = (WIDE[WORD[i]!]! / 2) * this.unit;
      if (Math.abs(x - p.position.x) < w && y - p.position.y < 9 * this.unit && y - p.position.y > -14 * this.unit) return i;
    }
    return null;
  }

  push(i: number, speed: number) {
    const l = this.letters[i]!;
    l.speed = THREE.MathUtils.clamp(l.speed + speed, -9, 9);
    l.shine = Math.min(0.5, l.shine + 0.06 * Math.abs(speed));
  }

  step(dt: number, line: Line, wallZ: number, top: number, bottom: number) {
    this.group.visible = light.uAway.value < 1 && this.box.top - 200 < bottom && this.box.top + this.box.height + 200 > top;
    if (!this.group.visible || !this.ready) return;
    if (!this.hung) {
      this.hung = true;
      this.onHang?.();
    }
    const h = Math.min(dt, 1 / 30);
    // The foot of a letter touches the wall before it hangs straight through it.
    const least = -Math.asin(Math.min(0.9, (-wallZ - 1.5 * this.unit) / (8 * this.unit)));
    for (const l of this.letters) {
      const f = l.figure!;
      if (l.wait > 0) l.wait -= dt;
      else if (!this.scene.still) {
        l.speed += (-30 * Math.sin(l.out) - 1.5 * l.speed) * h;
        l.out += l.speed * h;
        if (l.out < least) {
          l.out = least;
          l.speed *= -0.32;
        }
        l.dull = Math.max(0, l.dull - dt / 1.1);
        l.shine *= Math.exp(-h * 3);
      }
      line.chain.at(l.left, this.a);
      line.chain.at(l.right, this.b);
      f.root.position.copy(this.a).add(this.b).multiplyScalar(0.5);
      f.root.rotation.set(-l.out, 0, Math.atan2(this.b.y - this.a.y, this.b.x - this.a.x));
      f.root.scale.setScalar(this.unit);
      f.dull = smooth(0, 1, l.dull);
      f.shine = l.shine;
    }
  }
}
