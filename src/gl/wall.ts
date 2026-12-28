import * as THREE from 'three';
import { LIGHT_GLSL, light } from './light';

const VERTEX = /* glsl */ `
precision highp float;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
in vec3 position;
out vec3 vWorld;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vWorld = world.xyz;
  gl_Position = projectionMatrix * viewMatrix * world;
}
`;

/** Samples spread evenly over a disc, written out one by one. */
const spread = (taps: number, reach: number, line: (x: string, y: string) => string) =>
  Array.from({ length: taps }, (_, i) => {
    const r = Math.sqrt((i + 0.5) / taps) * reach;
    const a = i * 2.399963;
    return `  ${line((r * Math.cos(a)).toFixed(3), (r * Math.sin(a)).toFixed(3))}`;
  }).join('\n');

const FRAGMENT = (taps: number) => /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform sampler2D uGlow;
uniform float uGlowOn;
uniform vec4 uView;
in vec3 vWorld;
out vec4 color;
${LIGHT_GLSL}

float softShadow() {
  if (uShadowOn < 0.5) return 1.0;
  vec3 c = (uShadowMatrix * vec4(vWorld, 1.0)).xyz * 0.5 + 0.5;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0) return 1.0;
  c.z -= 0.0012;
  // Every pixel turns the disc by its own angle, so no edges show.
  float a = grit(gl_FragCoord.xy) * 6.2831853;
  mat2 turn = mat2(cos(a), sin(a), -sin(a), cos(a)) * uShadowTexel;
  float sum = 0.0;
${spread(taps, 2.2, (x, y) => `sum += texture(uShadow, c + vec3(turn * vec2(${x}, ${y}), 0.0));`)}
  return sum / ${taps.toFixed(1)};
}

float thrown() {
  if (uGlowOn < 0.5) return 0.0;
  vec2 uv = (vWorld.xy - uView.xy) / uView.zw;
  vec2 d = 1.0 / vec2(textureSize(uGlow, 0));
  float sum = 0.0;
${spread(12, 2.6, (x, y) => `sum += texture(uGlow, uv + d * vec2(${x}, ${y})).r;`)}
  return sum / 12.0;
}

void main() {
  vec3 sun = sunColour(vWorld.y);
  vec3 sky = skyColour(vWorld.y);
  float lit = sunOnWall(vWorld.xy) * softShadow();
  // Plaster: the low sun finds every grain.
  float grain = texture(uMasks, vWorld.xy / 300.0).b - 0.5;
  float broad = texture(uMasks, vWorld.yx / 3100.0 + 0.4).b - 0.5;
  vec3 c = sky * (1.0 + 0.05 * broad + 0.03 * grain) + sun * (lit * (1.0 + 0.16 * grain + 0.06 * broad) + thrown());
  color = vec4(toDisplay(c) + (grit(gl_FragCoord.xy + 7.0) - 0.5) / 255.0, 1.0);
}
`;

/** The plaster wall behind everything. It takes the sun, the shadows and what the silver throws back. */
export class Wall {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.RawShaderMaterial>;

  constructor(taps: number) {
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT(taps),
        uniforms: { ...light },
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10; // last, so covered pixels are skipped
  }

  /** Fill the view of a camera `distance` in front of the page. */
  place(width: number, height: number, centreY: number, distance: number) {
    const z = light.uWallZ.value;
    const k = (1 - z / distance) * 1.02;
    this.mesh.scale.set(width * k, height * k, 1);
    this.mesh.position.set(width / 2, centreY, z);
  }
}
