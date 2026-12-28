import * as THREE from 'three';
import { silver } from './silver';

export type P3 = [number, number, number];

/** A link is a wire bent to a long loop. `position`: which end, angle round the end, angle round the wire. */
const PLACE = /* glsl */ `
precision highp sampler2D;
uniform sampler2D uPath;
uniform int uCount;
uniform int uFirst;
uniform float uWire;
uniform float uHalf;
in vec3 position;

vec4 joint(int i) {
  i = clamp(i, 0, uCount - 1);
  return texelFetch(uPath, ivec2(i & 255, i >> 8), 0);
}

void place(out vec3 world, out vec3 normal, out vec3 local, out float free) {
  int i = gl_InstanceID + uFirst;
  vec4 P = joint(i), Q = joint(i + 1);
  vec3 X = Q.xyz - P.xyz;
  float L = max(length(X), 0.01);
  X /= L;
  // Every other link lies on its side, and none quite as the last.
  float roll = ((i & 1) == 0 ? 0.34 : 1.24) + 0.16 * sin(float(i) * 2.7);
  vec3 Y = normalize(cross(vec3(0.0, 0.0, 1.0), X) + vec3(0.0, 1e-4, 0.0));
  vec3 Z = cross(X, Y);
  vec3 y = Y * cos(roll) + Z * sin(roll);
  vec3 z = cross(X, y);
  vec2 o = vec2(cos(position.y), sin(position.y));
  float a = cos(position.z), b = sin(position.z);
  float x = position.x < 0.5 ? uHalf - uWire : L + uWire - uHalf;
  normal = (X * o.x + y * o.y) * a + z * b;
  world = P.xyz + X * (x + uHalf * o.x) + y * (uHalf * o.y) + normal * uWire;
  // A joint can leave its link out, where a letter takes its place.
  if (P.w > 0.5) world = P.xyz;
  local = position;
  free = 0.86;
}
`;

const STIFF = 9000;
const HOLD = 26;
const DAMP = 2.0;
/**
 * Seconds to a step, and always the same. Where steps change in length, as they do
 * when pictures are late, a string this stiff gathers speed out of nothing.
 */
const STEP = 1 / 180;

/**
 * The one chain the page hangs from. Its joints rest on a path given in page
 * coordinates, and move like a loose string round it.
 */
export class Chain {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  /** Resting joints: x, y, z, and 1 where no link follows. */
  rest = new Float32Array(0);
  count = 0;
  private offset = new Float32Array(0);
  private speed = new Float32Array(0);
  /** Seconds that did not fill a step yet. */
  private left = 0;
  /** 1 where it is held fast. */
  private pinned = new Uint8Array(0);
  private data = new Float32Array(256 * 4);
  private texture: THREE.DataTexture;
  private readonly v = new THREE.Vector3();
  private readonly own;

  constructor(bends: number, sides: number) {
    const g = new THREE.InstancedBufferGeometry();
    const pos: number[] = [];
    const index: number[] = [];
    // Two half circles; the straight sides are what joins them.
    const around: [number, number][] = [];
    for (let k = 0; k <= bends; k++) around.push([1, -Math.PI / 2 + (k / bends) * Math.PI]);
    for (let k = 0; k <= bends; k++) around.push([0, Math.PI / 2 + (k / bends) * Math.PI]);
    for (const [end, a] of around) for (let j = 0; j < sides; j++) pos.push(end, a, (j / sides) * Math.PI * 2);
    const n = around.length;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < sides; j++) {
        const a = i * sides + j;
        const b = i * sides + ((j + 1) % sides);
        const c = ((i + 1) % n) * sides + j;
        const d = ((i + 1) % n) * sides + ((j + 1) % sides);
        index.push(a, c, b, b, c, d);
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    this.texture = this.makeTexture();
    this.own = {
      uPath: { value: this.texture as THREE.Texture },
      uCount: { value: 0 },
      uFirst: { value: 0 },
      uWire: { value: 1.6 },
      uHalf: { value: 4.6 },
    };
    // So thin a wire throws back nothing one could see.
    const m = silver(PLACE, this.own, false);
    this.mesh = new THREE.Mesh(g, m.show);
    this.mesh.frustumCulled = false;
    this.mesh.userData.depth = m.depth;
  }

  /** Thickness of the wire, and half the width of a link. */
  shape(wire: number, half: number) {
    this.own.uWire.value = wire;
    this.own.uHalf.value = half;
  }

  private makeTexture() {
    const t = new THREE.DataTexture(this.data, 256, this.data.length / 1024, THREE.RGBAFormat, THREE.FloatType);
    t.minFilter = t.magFilter = THREE.NearestFilter;
    t.needsUpdate = true;
    return t;
  }

  /** Lay the joints; `pins` do not move, and after `gaps` no link follows. */
  lay(points: readonly P3[], pins: Iterable<number>, gaps: Iterable<number> = []) {
    const n = points.length;
    const keep = n === this.count;
    this.rest = new Float32Array(n * 4);
    points.forEach((p, i) => this.rest.set(p, i * 4));
    for (const i of gaps) this.rest[i * 4 + 3] = 1;
    if (!keep) {
      this.offset = new Float32Array(n * 3);
      this.speed = new Float32Array(n * 3);
    }
    this.pinned = new Uint8Array(n);
    this.pinned[0] = 1;
    this.pinned[n - 1] = 1;
    for (const i of pins) if (i >= 0 && i < n) this.pinned[i] = 1;
    this.count = n;
    const rows = Math.max(1, Math.ceil(n / 256));
    if (this.data.length !== rows * 1024) {
      this.data = new Float32Array(rows * 1024);
      this.texture.dispose();
      this.texture = this.makeTexture();
      this.own.uPath.value = this.texture;
    }
    this.own.uCount.value = n;
    this.upload(0, n - 1);
    this.window(0, n - 1);
  }

  /** Draw only the links between two joints. */
  window(a: number, b: number) {
    const first = Math.max(0, a - 1);
    const last = Math.min(this.count - 1, b + 1);
    this.own.uFirst.value = first;
    this.mesh.geometry.instanceCount = Math.max(0, last - first);
    this.mesh.visible = last > first;
  }

  /** Where joint i is now. */
  at(i: number, out: THREE.Vector3): THREE.Vector3 {
    const k = Math.min(Math.max(i, 0), this.count - 1);
    return out.set(
      this.rest[k * 4]! + this.offset[k * 3]!,
      this.rest[k * 4 + 1]! + this.offset[k * 3 + 1]!,
      this.rest[k * 4 + 2]! + this.offset[k * 3 + 2]!,
    );
  }

  /** Kick the chain near joint i. */
  pluck(i: number, vx: number, vy: number, vz: number, reach = 3) {
    for (let k = Math.max(0, i - reach); k <= Math.min(this.count - 1, i + reach); k++) {
      if (this.pinned[k]) continue;
      const w = Math.cos(((k - i) / (reach + 1)) * Math.PI * 0.5);
      this.speed[k * 3]! += vx * w;
      this.speed[k * 3 + 1]! += vy * w;
      this.speed[k * 3 + 2]! += vz * w;
    }
  }

  step(dt: number, a: number, b: number) {
    const from = Math.max(1, a - 16);
    const to = Math.min(this.count - 2, b + 16);
    const { offset, speed, pinned } = this;
    for (this.left += Math.min(dt, 1 / 20); this.left >= STEP; this.left -= STEP) {
      for (let i = from; i <= to; i++) {
        if (pinned[i]) continue;
        for (let k = 0; k < 3; k++) {
          const j = i * 3 + k;
          const pull = (offset[j - 3]! + offset[j + 3]! - 2 * offset[j]!) * STIFF - offset[j]! * HOLD;
          speed[j]! += pull * STEP;
          speed[j]! *= 1 - DAMP * STEP;
        }
      }
      for (let i = from; i <= to; i++) {
        if (pinned[i]) continue;
        for (let k = 0; k < 3; k++) offset[i * 3 + k]! += speed[i * 3 + k]! * STEP;
      }
    }
    this.upload(from - 1, to + 1);
  }

  /** Until the next step, joint i is drawn nearer to the eye by a part of the way, and the others less and less so as far as the nail on either side. */
  raise(i: number, eye: THREE.Vector3, part: number) {
    for (const way of [-1, 1]) {
      let n = 1;
      while (this.pinned[i + way * n] === 0) n++;
      for (let k = 0; k < n; k++) {
        const j = i + way * k;
        this.at(j, this.v).lerp(eye, part * (1 - k / n)).toArray(this.data, j * 4);
      }
    }
  }

  private upload(a: number, b: number) {
    const { data, rest, offset } = this;
    for (let i = Math.max(0, a); i <= Math.min(this.count - 1, b); i++) {
      data[i * 4] = rest[i * 4]! + offset[i * 3]!;
      data[i * 4 + 1] = rest[i * 4 + 1]! + offset[i * 3 + 1]!;
      data[i * 4 + 2] = rest[i * 4 + 2]! + offset[i * 3 + 2]!;
      data[i * 4 + 3] = rest[i * 4 + 3]!;
    }
    this.texture.needsUpdate = true;
  }
}

/** The curve a chain takes between two points, `slack` lower in the middle; joints `pitch` apart. */
export function drape(from: P3, to: P3, slack: number, pitch: number): P3[] {
  const fine = 64;
  const line: P3[] = Array.from({ length: fine + 1 }, (_, i) => {
    const t = i / fine;
    return [
      from[0] + (to[0] - from[0]) * t,
      from[1] + (to[1] - from[1]) * t - slack * 4 * t * (1 - t),
      from[2] + (to[2] - from[2]) * t,
    ];
  });
  return even(line, pitch);
}

/** The same line with its points evenly apart; as near to `pitch` as comes out whole. */
export function even(line: readonly P3[], pitch: number): P3[] {
  const along = [0];
  for (let i = 1; i < line.length; i++) along.push(along[i - 1]! + Math.hypot(...line[i]!.map((v, k) => v - line[i - 1]![k]!)));
  const whole = along.at(-1)!;
  const n = Math.max(1, Math.round(whole / pitch));
  const out: P3[] = [];
  let k = 0;
  for (let i = 0; i <= n; i++) {
    const s = (whole * i) / n;
    while (k < line.length - 2 && along[k + 1]! < s) k++;
    const t = Math.min(1, (s - along[k]!) / (along[k + 1]! - along[k]! || 1));
    out.push([0, 1, 2].map((c) => line[k]![c]! + (line[k + 1]![c]! - line[k]![c]!) * t) as P3);
  }
  return out;
}
