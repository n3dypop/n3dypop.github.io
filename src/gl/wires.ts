import * as THREE from 'three';
import { silver } from './silver';

/** A straight piece of wire with round ends, from one point to another. */
const PLACE = /* glsl */ `
in vec3 position;
in vec4 from;
in vec4 to;
void place(out vec3 world, out vec3 facing, out vec3 local, out float free) {
  vec3 y = to.xyz - from.xyz;
  float l = length(y);
  y = l > 1e-4 ? y / l : vec3(0.0, 1.0, 0.0);
  vec3 x = normalize(cross(y, abs(y.z) < 0.9 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0)));
  vec3 z = cross(x, y);
  // Half of the ball stays at each end.
  float end = position.y > 0.0 ? 1.0 : 0.0;
  facing = normalize(x * position.x + y * position.y + z * position.z);
  world = mix(from.xyz, to.xyz, end) + facing * mix(from.w, to.w, end);
  local = position;
  free = 1.0;
}
`;

export class Wires {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  private readonly from: THREE.InstancedBufferAttribute;
  private readonly to: THREE.InstancedBufferAttribute;
  private n = 0;

  constructor(readonly capacity: number, sides = 8) {
    const g = new THREE.InstancedBufferGeometry();
    const pos: number[] = [];
    const index: number[] = [];
    const rings = 4;
    for (let k = 0; k < rings * 2; k++) {
      // Down one half ball and, after a gap, down the other.
      const a = ((k < rings ? k : k - 1) / (rings * 2 - 2)) * Math.PI;
      const y = k === rings - 1 ? 1e-4 : k === rings ? -1e-4 : Math.cos(a);
      for (let j = 0; j < sides; j++) {
        const b = (j / sides) * Math.PI * 2;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        pos.push(r * Math.cos(b), y, r * Math.sin(b));
      }
    }
    for (let k = 0; k < rings * 2 - 1; k++) {
      for (let j = 0; j < sides; j++) {
        const a = k * sides + j;
        const b = k * sides + ((j + 1) % sides);
        index.push(a, b, a + sides, b, b + sides, a + sides);
      }
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    this.from = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.to = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.from.setUsage(THREE.DynamicDrawUsage);
    this.to.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('from', this.from);
    g.setAttribute('to', this.to);
    const m = silver(PLACE, {}, false);
    this.mesh = new THREE.Mesh(g, m.show);
    this.mesh.frustumCulled = false;
    this.mesh.userData.depth = m.depth;
  }

  begin() {
    this.n = 0;
  }

  add(ax: number, ay: number, az: number, ar: number, bx: number, by: number, bz: number, br: number) {
    if (this.n >= this.capacity) return;
    this.from.setXYZW(this.n, ax, ay, az, ar);
    this.to.setXYZW(this.n, bx, by, bz, br);
    this.n++;
  }

  end() {
    for (const a of [this.from, this.to]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * 4);
      a.needsUpdate = true;
    }
    this.mesh.geometry.instanceCount = this.n;
    this.mesh.visible = this.n > 0;
  }
}
