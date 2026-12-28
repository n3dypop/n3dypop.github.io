import * as THREE from 'three';
import { CAST_PLACE, glass, liquid, silver, stain, stone } from './silver';

/** One piece of a figure. Pieces of the same name move together; "a/b" sits on "a". */
export interface CastPart {
  name: string;
  kind: 'silver' | 'stone' | 'liquid' | 'glass';
  pivot: [number, number, number];
  geometry: THREE.BufferGeometry;
  /** So many triangles, the first ones, throw light back that can be seen. */
  bright: number;
  /** Only the letters: where the chain leaves on the right. */
  right?: number;
}

export interface Cast {
  /** Height at which the jump ring touches it, and how much larger that ring has to be. */
  hang: [number, number];
  lo: [number, number, number];
  hi: [number, number, number];
  parts: CastPart[];
}

interface Head {
  hang: [number, number];
  lo: [number, number, number];
  hi: [number, number, number];
  parts: (Omit<CastPart, 'geometry'> & { vertices: number; triangles: number; lo: number[]; size: number[] })[];
}

/** Fetch a figure. A connection that is gone may come back, so it asks again, less and less often. */
export async function loadCast(figure: string): Promise<Cast> {
  for (let pause = 1000; ; pause = Math.min(pause * 2, 30000)) {
    try {
      return await readCast(`./silver/${figure}.cast`);
    } catch {
      await new Promise((r) => setTimeout(r, pause));
    }
  }
}

/** Read a `.cast` file: gzip, a JSON head, then columns of 16-bit differences. */
async function readCast(url: string): Promise<Cast> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const data = await new Response(res.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const length = new DataView(data).getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 8, length))) as Head;
  // Low bytes first, then all the high ones.
  const bytes = new Uint8Array(data, 8 + length);
  const n = bytes.length / 2;
  let at = 0;
  const column = (count: number) => {
    const out = new Uint16Array(count);
    let v = 0;
    for (let i = 0; i < count; i++, at++) out[i] = v = (v + (bytes[at]! | (bytes[n + at]! << 8))) & 0xffff;
    return out;
  };
  const parts = head.parts.map(({ vertices, triangles, lo, size, ...part }): CastPart => {
    const [x, y, z, nx, ny, open] = Array.from({ length: 6 }, () => column(vertices));
    const place = new Float32Array(vertices * 3);
    const facing = new Int16Array(vertices * 2);
    const free = new Uint8Array(vertices);
    for (let i = 0; i < vertices; i++) {
      place[i * 3] = lo[0]! + (x![i]! / 65535) * size[0]!;
      place[i * 3 + 1] = lo[1]! + (y![i]! / 65535) * size[1]!;
      place[i * 3 + 2] = lo[2]! + (z![i]! / 65535) * size[2]!;
      facing[i * 2] = nx![i]!;
      facing[i * 2 + 1] = ny![i]!;
      free[i] = open![i]!;
    }
    const index = new Uint16Array(triangles * 3);
    let high = 0;
    for (let i = 0; i < index.length; i++, at++) {
      const code = bytes[at]! | (bytes[n + at]! << 8);
      index[i] = high - code;
      if (!code) high++;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(place, 3));
    geometry.setAttribute('facing', new THREE.BufferAttribute(facing, 2, true));
    geometry.setAttribute('open', new THREE.BufferAttribute(free, 1, true));
    geometry.setIndex(new THREE.BufferAttribute(index, 1));
    return { ...part, geometry };
  });
  return { hang: head.hang, lo: head.lo, hi: head.hi, parts };
}

/** One of each material a cast can need, to be compiled before the first cast arrives. */
export function samples(): THREE.Group {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
  g.setAttribute('facing', new THREE.BufferAttribute(new Int16Array(6), 2, true));
  g.setAttribute('open', new THREE.BufferAttribute(new Uint8Array(3), 1, true));
  const group = new THREE.Group();
  const kinds: { show: THREE.Material; depth?: THREE.Material; glow?: THREE.Material }[] = [silver, (p: string) => stone(p, '#fff', 1), (p: string) => liquid(p, '#fff'), glass, (p: string) => stain(p, '#fff')].map((make) => make(CAST_PLACE));
  for (const m of kinds) {
    const mesh = new THREE.Mesh(g, m.show);
    mesh.userData.depth = m.depth;
    mesh.userData.glow = m.glow;
    group.add(mesh);
  }
  return group;
}

/** What a figure is set with: a pearl, an opal, or stones of these colours, one after the other. */
export type Stone = 'pearl' | 'opal' | `#${string}`;

const WHITE = { pearl: { kind: 1, colour: '#f3ebe8' }, opal: { kind: 2, colour: '#dfe7ea' } } as const;

/** Room for where the eye sees the corners of one part. */
let spots = new Float32Array(0);

/** How far a line between two points passes from 0, 0. */
function aside(ax: number, ay: number, bx: number, by: number) {
  const x = bx - ax;
  const y = by - ay;
  const t = THREE.MathUtils.clamp(-(ax * x + ay * y) / (x * x + y * y || 1), 0, 1);
  return Math.hypot(ax + x * t, ay + y * t);
}

/** A figure on the page: silver, its stones, and the parts that move. */
export class Figure {
  readonly root = new THREE.Group();
  /** By name; each turns about its own pivot. */
  readonly parts = new Map<string, THREE.Group>();
  readonly hang: readonly [number, number];
  readonly lo: readonly [number, number, number];
  readonly hi: readonly [number, number, number];
  private readonly solid: THREE.Mesh[] = [];
  private readonly own = { uHeld: { value: 0 } };
  readonly silver = silver(CAST_PLACE, this.own);
  private readonly stones: ReturnType<typeof stone>[];
  liquid?: ReturnType<typeof liquid>;

  constructor(cast: Cast, set: Stone) {
    this.hang = cast.hang;
    this.lo = cast.lo;
    this.hi = cast.hi;
    const white = set === 'pearl' || set === 'opal' ? WHITE[set] : undefined;
    const colours = white ? [white.colour] : set.split(' ');
    this.stones = colours.map((c) => stone(CAST_PLACE, c, white?.kind ?? 0, this.own));
    let n = 0;
    for (const p of cast.parts) {
      let path = '';
      let host = this.root;
      for (const step of p.name.split('/')) {
        path = path ? `${path}/${step}` : step;
        let group = this.parts.get(path);
        if (!group) {
          group = new THREE.Group();
          // Pivots are told in the figure's own space.
          group.position.set(...p.pivot);
          for (let o: THREE.Object3D | null = host; o && o !== this.root; o = o.parent) group.position.sub(o.position);
          this.parts.set(path, group);
          host.add(group);
        }
        host = group;
      }
      const i = p.kind === 'stone' ? n++ % colours.length : 0;
      host.add(this.mesh(p, this.stones[i]!, colours[i]!, set !== 'pearl'));
    }
  }

  /** The furthest behind the page and the furthest before it that any of it reaches, turned as it is now. */
  reach(): [number, number] {
    this.root.updateMatrixWorld();
    let back = Infinity;
    let front = -Infinity;
    for (const { geometry, matrixWorld } of this.solid) {
      const p = geometry.getAttribute('position').array;
      const e = matrixWorld.elements;
      const [x, y, z, at] = [e[2]!, e[6]!, e[10]!, e[14]!];
      for (let i = 0; i < p.length; i += 3) {
        const far = x * p[i]! + y * p[i + 1]! + z * p[i + 2]! + at;
        if (far < back) back = far;
        if (far > front) front = far;
      }
    }
    return [back, front];
  }

  /**
   * How many pixels a place on the page is from it, as the eye sees it now, and how near to the eye it is there.
   * From 8 px on it is too far, except in the box it fills while it hangs still at its home and faces the eye:
   * it would turn away from the pointer that touches its side.
   */
  near(x: number, y: number, eye: THREE.Vector3, home: THREE.Vector3): { off: number; front: number } {
    let off = 0;
    let front = 0;
    const v = new THREE.Vector3();
    /** Turns `v` into where the eye sees it, from that place, and how much larger there than on the page. */
    const see = (place: THREE.Matrix4) => {
      v.applyMatrix4(place);
      const k = eye.z / (eye.z - v.z);
      return v.set(eye.x + (v.x - eye.x) * k - x, eye.y + (v.y - eye.y) * k - y, k);
    };
    /** Whether a box is not near enough for anything in it to count. */
    const beyond = ({ min, max }: THREE.Box3, place: THREE.Matrix4) => {
      const seen = new THREE.Box3();
      for (let i = 0; i < 8; i++) {
        v.set(i & 1 ? min.x : max.x, i & 2 ? min.y : max.y, i & 4 ? min.z : max.z);
        seen.expandByPoint(see(place));
      }
      return seen.min.x > off || seen.max.x < -off || seen.min.y > off || seen.max.y < -off;
    };
    const box = new THREE.Box3(new THREE.Vector3(...this.lo), new THREE.Vector3(...this.hi));
    const still = !beyond(box, new THREE.Matrix4().compose(home, new THREE.Quaternion(), this.root.scale));
    off = still ? Infinity : 8;
    this.root.updateMatrixWorld();
    for (const { geometry, matrixWorld } of this.solid) {
      if (beyond(geometry.boundingBox!, matrixWorld)) continue;
      const p = geometry.getAttribute('position');
      if (spots.length < p.count * 3) spots = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        see(matrixWorld).toArray(spots, i * 3);
      }
      const corners = geometry.index!.array;
      for (let i = 0; i < corners.length; i += 3) {
        const a = corners[i]! * 3;
        const b = corners[i + 1]! * 3;
        const c = corners[i + 2]! * 3;
        const ax = spots[a]!;
        const ay = spots[a + 1]!;
        const bx = spots[b]!;
        const by = spots[b + 1]!;
        const cx = spots[c]!;
        const cy = spots[c + 1]!;
        if (Math.min(ax, bx, cx) > off || Math.max(ax, bx, cx) < -off || Math.min(ay, by, cy) > off || Math.max(ay, by, cy) < -off) continue;
        // What part of the triangle lies between the place and each of its sides.
        const area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
        const u = (bx * cy - by * cx) / area;
        const w = (cx * ay - cy * ax) / area;
        if (u >= 0 && w >= 0 && u + w <= 1) {
          off = 0;
          front = Math.max(front, u * spots[a + 2]! + w * spots[b + 2]! + (1 - u - w) * spots[c + 2]!);
        } else if (off) off = Math.min(off, aside(ax, ay, bx, by), aside(bx, by, cx, cy), aside(cx, cy, ax, ay));
      }
    }
    return { off: still || off < 8 ? off : Infinity, front };
  }

  private mesh(p: CastPart, set: ReturnType<typeof stone>, colour: string, clear: boolean) {
    p.geometry.computeBoundingBox();
    let m: { show: THREE.Material; depth?: THREE.Material; glow?: THREE.Material };
    if (p.kind === 'silver') m = this.silver;
    else if (p.kind === 'stone') m = set;
    else if (p.kind === 'glass') m = glass(CAST_PLACE, this.own);
    else {
      this.liquid = liquid(CAST_PLACE, colour, this.own);
      const { min, max } = p.geometry.boundingBox!;
      this.liquid.uniforms.uInside.value.set((min.x + max.x) / 2, (min.y + max.y) / 2, (max.x - min.x) / 2, (max.y - min.y) / 2);
      m = this.liquid;
    }
    const mesh = new THREE.Mesh(p.geometry, m.show);
    mesh.frustumCulled = false;
    mesh.position.set(-p.pivot[0], -p.pivot[1], -p.pivot[2]);
    mesh.userData.depth = m.depth;
    mesh.userData.glow = p.bright ? m.glow : undefined;
    mesh.userData.bright = p.bright;
    if (p.kind === 'glass') mesh.renderOrder = 20;
    if (p.kind === 'liquid' || (p.kind === 'stone' && clear)) {
      // Its shadow is coloured light, which goes onto the wall once that is there.
      const own = p.kind === 'liquid' ? { ...this.own, uLevel: this.liquid!.uniforms.uLevel } : this.own;
      const shade = new THREE.Mesh(p.geometry, stain(CAST_PLACE, colour, own).show);
      shade.frustumCulled = false;
      shade.renderOrder = 11;
      mesh.add(shade);
      mesh.userData.depth = undefined;
    }
    this.solid.push(mesh);
    return mesh;
  }

  set shine(v: number) {
    this.silver.uniforms.uShine.value = v * 0.5;
    for (const s of this.stones) s.uniforms.uShine.value = v;
    if (this.liquid) this.liquid.uniforms.uShine.value = v;
  }

  /** Held to the light: the dark leaves it alone. */
  set held(v: boolean) {
    this.own.uHeld.value = v ? 1 : 0;
  }

  set dull(v: number) {
    this.silver.uniforms.uDull.value = v;
  }
}
