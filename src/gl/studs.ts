import * as THREE from 'three';
import { silver } from './silver';

const PLACE = /* glsl */ `
in vec3 position;
in vec3 normal;
in vec4 spot;
void place(out vec3 world, out vec3 facing, out vec3 local, out float free) {
  world = spot.xyz + position * spot.w;
  facing = normal;
  local = position;
  free = 1.0;
}
`;

/** The nails the chain hangs from: domed heads on short pins. */
export class Studs {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  private spots: THREE.InstancedBufferAttribute;

  constructor() {
    const side: THREE.Vector2[] = [];
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 0.5;
      side.push(new THREE.Vector2(Math.max(0.001, Math.sin(a)), 0.62 * Math.cos(a)));
    }
    side.push(new THREE.Vector2(0.98, -0.1), new THREE.Vector2(0.84, -0.16), new THREE.Vector2(0.42, -0.2), new THREE.Vector2(0.4, -4));
    const lathe = new THREE.LatheGeometry(side.reverse(), 30).rotateX(Math.PI / 2);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', lathe.getAttribute('position'));
    g.setAttribute('normal', lathe.getAttribute('normal'));
    g.setIndex(lathe.getIndex());
    this.spots = new THREE.InstancedBufferAttribute(new Float32Array(4 * 64), 4);
    g.setAttribute('spot', this.spots);
    const m = silver(PLACE, {}, false);
    this.mesh = new THREE.Mesh(g, m.show);
    this.mesh.frustumCulled = false;
    this.mesh.userData.depth = m.depth;
  }

  put(spots: readonly (readonly [number, number, number])[], size: number) {
    if (spots.length * 4 > this.spots.array.length) {
      this.spots = new THREE.InstancedBufferAttribute(new Float32Array(4 * spots.length), 4);
      this.mesh.geometry.setAttribute('spot', this.spots);
    }
    spots.forEach(([x, y, z], i) => this.spots.setXYZW(i, x, y, z, size));
    this.spots.needsUpdate = true;
    this.mesh.geometry.instanceCount = spots.length;
  }
}
