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
  const kinds: { show: THREE.Material; depth?: THREE.Material; glow?: THREE.Material }[] = [silver, (p: string) => stone(p, '#fff', true), (p: string) => liquid(p, '#fff'), glass, (p: string) => stain(p, '#fff')].map((make) => make(CAST_PLACE));
  for (const m of kinds) {
    const mesh = new THREE.Mesh(g, m.show);
    mesh.userData.depth = m.depth;
    mesh.userData.glow = m.glow;
    group.add(mesh);
  }
  return group;
}

export interface Gem {
  colour: string;
  pearl?: boolean;
}

/** A figure on the page: silver, its stone, and the parts that move. */
export class Figure {
  readonly root = new THREE.Group();
  /** By name; each turns about its own pivot. */
  readonly parts = new Map<string, THREE.Group>();
  readonly hang: readonly [number, number];
  readonly lo: readonly [number, number, number];
  readonly hi: readonly [number, number, number];
  private readonly own = { uHeld: { value: 0 } };
  readonly silver = silver(CAST_PLACE, this.own);
  readonly stone;
  liquid?: ReturnType<typeof liquid>;

  constructor(cast: Cast, gem: Gem) {
    this.hang = cast.hang;
    this.lo = cast.lo;
    this.hi = cast.hi;
    this.stone = stone(CAST_PLACE, gem.colour, !!gem.pearl, this.own);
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
      host.add(this.mesh(p, gem));
    }
  }

  private mesh(p: CastPart, gem: Gem) {
    let m: { show: THREE.Material; depth?: THREE.Material; glow?: THREE.Material };
    if (p.kind === 'silver') m = this.silver;
    else if (p.kind === 'stone') m = this.stone;
    else if (p.kind === 'glass') m = glass(CAST_PLACE, this.own);
    else {
      this.liquid = liquid(CAST_PLACE, gem.colour, this.own);
      p.geometry.computeBoundingBox();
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
    if (p.kind === 'liquid' || (p.kind === 'stone' && !gem.pearl)) {
      // Its shadow is coloured light, which goes onto the wall once that is there.
      const own = p.kind === 'liquid' ? { ...this.own, uLevel: this.liquid!.uniforms.uLevel } : this.own;
      const shade = new THREE.Mesh(p.geometry, stain(CAST_PLACE, gem.colour, own).show);
      shade.frustumCulled = false;
      shade.renderOrder = 11;
      mesh.add(shade);
      mesh.userData.depth = undefined;
    }
    return mesh;
  }

  set shine(v: number) {
    this.silver.uniforms.uShine.value = v * 0.5;
    this.stone.uniforms.uShine.value = v;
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
