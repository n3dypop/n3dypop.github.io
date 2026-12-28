import { light } from '../gl/light';
import type { P3 } from '../gl/chain';
import { Wires } from '../gl/wires';

export interface RackSize {
  left: number;
  floor: number;
  wide: number;
  tall: number;
  /** Radius of a bead, and the depth of its middle. */
  r: number;
  z: number;
  wire: number;
}

/** The frame that holds the pile: two bent silver wires on short arms. */
export class Rack {
  private readonly wires = new Wires(220, 12);
  readonly mesh = this.wires.mesh;

  build({ left, floor, wide, tall, r, z, wire }: RackSize) {
    const { wires } = this;
    wires.begin();
    const line = (points: P3[], thick: number) => {
      for (let i = 1; i < points.length; i++) wires.add(...points[i - 1]!, thick, ...points[i]!, thick);
    };
    // A bead rests on two wires, so it sinks a little between them.
    const apart = r * 0.62;
    const sink = r - Math.sqrt((r + wire) ** 2 - apart ** 2);
    const L = left + sink;
    const R = left + wide - sink;
    const B = floor + sink;
    const T = floor + tall;
    const round = r * 0.8;
    const lip = r * 0.5;
    const bent = (depth: number): P3[] => {
      const half: [number, number][] = [];
      // From the top of the left side round the corner; the right side is its mirror.
      for (let i = 0; i <= 6; i++) half.push([-lip * (1 - i / 6) ** 2, T + lip * 1.4 * (1 - i / 6)]);
      for (let i = 0; i <= 7; i++) {
        const a = (i / 7) * Math.PI * 0.5;
        half.push([round * (1 - Math.cos(a)), B + round * (1 - Math.sin(a))]);
      }
      return [...half.map(([x, y]): P3 => [L + x, y, depth]), ...half.reverse().map(([x, y]): P3 => [R - x, y, depth])];
    };
    for (const depth of [z - apart, z + apart]) {
      const path = bent(depth);
      line(path, wire);
      for (const end of [path[0]!, path.at(-1)!]) wires.add(...end, wire * 2.3, ...end, wire * 2.3);
    }
    // Short pieces join the two, below where the beads lie.
    const rungs = Math.max(3, Math.round(wide / (r * 4.4)));
    for (let i = 0; i <= rungs; i++) {
      const x = L + round + ((R - L - round * 2) * i) / rungs;
      line([[x, B - wire, z - apart], [x, B - wire, z + apart]], wire * 0.8);
    }
    for (const y of [T - r * 0.2, floor + tall * 0.5]) {
      for (const [x, out] of [[L, -1], [R, 1]] as const) line([[x + out * wire, y, z - apart], [x + out * wire, y, z + apart]], wire * 0.8);
    }
    // Arms to the wall.
    const wall = light.uWallZ.value;
    for (const x of [L, R]) line([[x, floor + tall * 0.72, z - apart], [x, floor + tall * 0.72, wall]], wire * 1.2);
    for (const k of [0.25, 0.75]) line([[L + (R - L) * k, B, z - apart], [L + (R - L) * k, B, wall]], wire * 1.2);
    wires.end();
  }
}
