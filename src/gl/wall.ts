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
uniform sampler2D uPicture;
uniform vec4 uFrame;
uniform float uThrow;
uniform float uFocus;
uniform vec2 uFrom;
uniform vec4 uWords;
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
  // Pale words need the dark.
  vec2 a = uWords.zw - abs(vWorld.xy - uWords.xy);
  float room = 1.0 - 0.94 * uDim * smoothstep(-56.0, -8.0, min(a.x, a.y));
  vec2 uv = (vWorld.xy - uView.xy) / uView.zw;
  // In the dark one would see every triangle that threw it, so it is softer there.
  float soft = 2.6 * uDim;
  vec2 d = exp2(soft) / vec2(textureSize(uGlow, 0));
  float sum = 0.0;
${spread(12, 2.6, (x, y) => `sum += textureLod(uGlow, uv + d * vec2(${x}, ${y}), soft).r;`)}
  return room * sum / 12.0;
}

// A mirror polished over a relief throws the relief on the wall. Out of focus it is only a glow.
// The second value tells how much of the wall it takes for itself.
vec3 magic(vec2 p, out float w) {
  w = 0.0;
  if (uThrow < 0.004) return vec3(0.0);
  float blur = 1.0 - uFocus;
  vec2 q = (p - uFrame.xy) / uFrame.zw;
  // It arrives at a slant.
  q += vec2(q.y * 0.012, -q.x * 0.024);
  q += blur * 0.05 * vec2(sin(p.y * 0.021 + uTime), cos(p.x * 0.017 + uTime * 1.3));
  // The corners are cut, as on everything here.
  vec2 a = uFrame.zw * (1.0 - abs(q));
  float inside = min(min(a.x, a.y), (a.x + a.y) * 0.7071 - 13.0);
  float edge = 2.0 + 60.0 * blur;
  float body = smoothstep(-edge, edge, inside);
  // The way it takes through the dusty air.
  vec2 to = uFrame.xy - uFrom;
  float along = dot(p - uFrom, to) / dot(to, to);
  float across = abs(dot(p - uFrom, vec2(-to.y, to.x)) / length(to));
  float wide = mix(34.0, min(uFrame.z, uFrame.w) * 0.96, clamp(along, 0.0, 1.0));
  float shaft = 0.030 * uDim * smoothstep(0.02, 0.2, along) * (1.0 - smoothstep(0.35, 0.98, along)) * (1.0 - smoothstep(wide * 0.55, wide, across));
  vec2 uv = q * 0.5 + 0.5;
  vec2 texels = fwidth(uv) * vec2(textureSize(uPicture, 0));
  if (body + shaft < 0.002) return vec3(0.0);
  vec2 off = (q * 0.0010 + 0.0002) * (1.0 + 5.0 * blur);
  float lod = max(0.0, log2(max(1.0, max(texels.x, texels.y))) - 0.4) + blur * 6.0;
  vec3 pic = vec3(textureLod(uPicture, uv - off, lod).r, textureLod(uPicture, uv, lod).g, textureLod(uPicture, uv + off, lod).b);
  pic = pow(pic, vec3(mix(1.0, 1.5, uDim)));
  // Light gathers a little at the rim of what a mirror throws, and is never quite even.
  float rim = 0.20 * uFocus * exp(-abs(inside - 3.0) / 5.0);
  float uneven = 0.86 + 0.28 * texture(uMasks, p / 900.0 + 0.2).g;
  vec3 light = (0.050 + rim + pic * 0.94) * body * uneven + shaft;
  w = body * uThrow;
  return light * mix(sunColour(p.y) * 1.25, vec3(1.0, 0.95, 0.86), uDim) * uThrow;
}

void main() {
  vec3 sun = sunColour(vWorld.y);
  vec3 sky = skyColour(vWorld.y);
  float lit = sunOnWall(vWorld.xy) * softShadow();
  // Plaster: the low sun finds every grain.
  float grain = texture(uMasks, vWorld.xy / 300.0).b - 0.5;
  float broad = texture(uMasks, vWorld.yx / 3100.0 + 0.4).b - 0.5;
  float taken;
  vec3 picture = magic(vWorld.xy, taken) * (1.0 + 0.10 * grain);
  vec3 c = sky * (1.0 + 0.05 * broad + 0.03 * grain) + sun * (lit * (1.0 + 0.16 * grain + 0.06 * broad) + thrown() * (1.0 - 0.8 * taken)) + picture;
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
