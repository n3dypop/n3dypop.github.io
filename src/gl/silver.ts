import * as THREE from 'three';
import { LIGHT_GLSL, light } from './light';
import { SHARP } from './room';

/**
 * Polished silver, and the stones set in it. A mirror is only as good as what
 * it sees, so the silver looks into a painted room, and behind it at the wall
 * as it really is.
 */

export const MIRROR_GLSL = /* glsl */ `
uniform sampler2D uRoom;
float band(float x, float a, float b, float s) { return smoothstep(a - s, a + s, x) - smoothstep(b - s, b + s, x); }

// Silver keeps its colour in red light, as eyes see it.
vec3 cooler(vec3 light) {
  float grey = dot(light, vec3(0.35, 0.5, 0.15));
  return mix(light, vec3(grey), 0.66 * smoothstep(0.2, 1.1, (light.r - light.b) / max(grey, 1e-4)));
}

// The room, with its window on the left (side 1) or on the right (side -1).
vec3 room(vec3 r, float side, float lod, vec3 sun, vec3 sky) {
  vec2 q = vec2(r.x * side, r.y) / (1.0 + max(r.z, 0.0));
  vec3 m = textureLod(uRoom, q * 0.5 + 0.5, lod).rgb;
  return (sky * m.r + sun * m.g) * mix(vec3(1.0), vec3(0.976, 1.0, 1.072), m.b);
}

// What the silver sees from p in the direction r. s: how blurred, 0 is a mirror.
vec3 mirror(vec3 p, vec3 r, float s) {
  vec3 sun = cooler(sunColour(p.y));
  vec3 sky = cooler(skyColour(p.y));
  float gain = waking(sun + sky);
  // The window is on the sunny side; towards noon it moves over.
  float lod = log2(max(s, ${SHARP}) / ${SHARP});
  vec3 front = mix(room(r, 1.0, lod, sun, sky), room(r, -1.0, lod, sun, sky), smoothstep(-0.22, 0.22, uSun.x));

  // Behind it, the wall as it really is. Close to the silver it gets little light,
  // which draws the dark rim that parts silver from white.
  float far = min((uWallZ - p.z) / min(r.z, -0.05), 420.0);
  vec2 q = p.xy + r.xy * far;
  float lit = sunOnWall(q) * shadowAt(vec3(q, uWallZ), vec3(0.0));
  vec3 wall = (sky * 0.62 + sun * lit * 0.55) * mix(1.0, 0.42, smoothstep(-0.35, -0.95, r.z));
  return mix(wall, front * gain, smoothstep(-0.06 - s, 0.06 + s, r.z));
}

// The window alone, as a round stone shows it: small and sharp.
float glint(vec3 r) {
  float az = atan(r.x * (uSun.x < 0.0 ? -1.0 : 1.0), max(r.z, 0.02));
  float el = asin(clamp(r.y, -1.0, 1.0));
  float w = band(az, 0.42, 1.10, 0.05) * band(el, 0.34, 0.98, 0.05);
  return w * rise(abs(az - 0.76) - 0.03, 0.02) * rise(abs(el - 0.66) - 0.03, 0.02);
}
`;

/** Every shape says where a point is and how it faces: `place()`. */
const vertex = (place: string, mode: 'show' | 'depth' | 'glow') => /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
${mode === 'glow' ? `uniform vec4 uView;\n${LIGHT_GLSL}` : ''}
${place}
${
  mode === 'show'
    ? /* glsl */ `
out vec3 vWorld;
out vec3 vNormal;
out vec3 vLocal;
out float vOpen;
void main() {
  vec3 world, normal, local;
  float open = 1.0;
  place(world, normal, local, open);
  vWorld = world;
  vNormal = normal;
  vLocal = local;
  vOpen = open;
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`
    : mode === 'depth'
      ? /* glsl */ `
void main() {
  vec3 world, normal, local;
  float open;
  place(world, normal, local, open);
  gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`
      : /* glsl */ `
// Instead of where it is, a point is drawn where its reflection meets the wall.
out vec3 vFrom;
out vec2 vHow;
void main() {
  vec3 world, normal, local;
  float open = 1.0;
  place(world, normal, local, open);
  normal = normalize(normal);
  vec3 r = reflect(-uSun, normal);
  vec2 hit = world.xy + r.xy * (uWallZ - world.z) / min(r.z, -0.1);
  vFrom = world;
  float face = dot(normal, uSun);
  vHow = vec2(face, max(face, 0.0) * smoothstep(0.35, 0.9, open) * smoothstep(0.1, 0.28, -r.z) * sunAt(world) / uSun.z);
  gl_Position = vec4((hit - uView.xy) / uView.zw * 2.0 - 1.0, 0.0, 1.0);
}`
}
`;

const SHOW = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec3 cameraPosition;
uniform float uDull;    // 1 is tarnished, 0 polished
uniform float uShine;   // a little more light, while it is touched
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
in float vOpen;
out vec4 color;
${LIGHT_GLSL}
${MIRROR_GLSL}
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float nv = clamp(dot(n, v), 0.0, 1.0);
  // Where the surface bends within a pixel, the picture in it blurs.
  float bend = length(fwidth(n));
  float s = clamp(0.03 + bend * 0.42, 0.0, 0.5);
  float dull = uDull;
  s = mix(s, max(s, 0.42), dull);
  vec3 r = reflect(-v, n);
  float open = clamp(vOpen * 1.12, 0.0, 1.0);
  vec3 seen = mirror(vWorld, r, s);
  // In a corner it sees mostly itself, and the polish has left it dark.
  float free = smoothstep(0.12, 0.86, open);
  seen *= mix(0.10, 1.0, free);
  vec3 silver = mix(vec3(0.965, 0.950, 0.940), vec3(1.0), pow(1.0 - nv, 5.0));
  silver = mix(silver, vec3(0.30, 0.25, 0.27), dull * 0.8);
  vec3 c = seen * silver;
  float lit = sunAt(vWorld) * shadowAt(vWorld, n);
  float d = 1.0 - dot(r, uSun);
  float k = 0.0011 + s * s * 1.6;
  c += cooler(sunColour(vWorld.y)) * lit * free * mix(1.0, 0.1, dull) * min(26.0, 0.030 / k) * exp(-d / k);
  c *= 1.0 + uShine;
  color = vec4(toDisplay(c) + (grit(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}
`;

const STONE = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec3 cameraPosition;
uniform vec3 uStone;
uniform float uPearl;
uniform float uShine;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
in float vOpen;
out vec4 color;
${LIGHT_GLSL}
${MIRROR_GLSL}
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float nv = clamp(dot(n, v), 0.0, 1.0);
  vec3 r = reflect(-v, n);
  float s = clamp(0.03 + length(fwidth(n)) * 0.4, 0.0, 0.5);
  vec3 sun = sunColour(vWorld.y), sky = skyColour(vWorld.y);
  float gain = waking(sun + sky);
  sun *= gain;
  sky *= gain;
  float lit = sunAt(vWorld) * shadowAt(vWorld, n);
  float face = dot(n, uSun);
  float free = mix(0.45, 1.0, vOpen);
  vec3 c;
  if (uPearl > 0.5) {
    // Nacre: white all through, with a breath of pink and green on the skin.
    float wrap = clamp((face + 0.5) / 1.5, 0.0, 1.0);
    vec3 body = uStone * (sky * (1.02 + 0.30 * n.y) + sun * wrap * wrap * mix(0.55, 1.35, lit));
    vec3 nacre = 0.5 + 0.5 * cos(4.6 * nv + vec3(0.2, 2.1, 3.6));
    c = body * mix(vec3(1.0), 0.88 + 0.26 * nacre, 0.6) * free;
    c = mix(c, mirror(vWorld, r, max(s, 0.24)), 0.14 + 0.45 * pow(1.0 - nv, 3.0));
    c += (sun + sky) * 0.30 * glint(r);
  } else {
    // Thin stone is pale, thick stone deep. The light goes in at the top and gathers at the far side.
    vec3 pale = pow(uStone, vec3(0.55));
    vec3 deep = uStone * mix(vec3(0.22), uStone, 0.55);
    vec3 far = normalize(vec3(-uSun.xy * 1.15, 0.55));
    float gather = clamp(dot(n, far), 0.0, 1.0);
    float in_ = mix(0.42, 1.0, lit);
    c = mix(pale * 0.62, deep, smoothstep(0.05, 0.85, nv)) * (sky * 1.1 + sun * 0.7 * in_);
    c += pale * (sky * 0.45 + sun * 1.35 * in_) * pow(gather, 2.6);
    c *= free;
    c += mirror(vWorld, r, max(s, 0.10)) * (0.02 + 0.9 * pow(1.0 - nv, 5.0));
    c += (sun + sky) * glint(r) * mix(0.42, 0.75, lit);
  }
  float d = 1.0 - dot(r, uSun);
  float k = 0.0016 + s * s * 1.6;
  c += sun * lit * min(9.0, 0.012 / k) * exp(-d / k);
  c *= 1.0 + uShine;
  color = vec4(toDisplay(c) + (grit(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
}
`;

// What a bottle holds. Its surface stays level however the bottle swings.
const LIQUID = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec3 cameraPosition;
uniform vec3 uStone;
uniform vec4 uLevel;   // a point of the surface, its slope, how high the liquid stands
uniform vec4 uInside;  // centre and half size of the hollow
uniform float uShine;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
in float vOpen;
out vec4 color;
${LIGHT_GLSL}
void main() {
  float over = vWorld.y - uLevel.y - (vWorld.x - uLevel.x) * uLevel.z;
  if (over > 0.0) discard;
  vec3 sun = sunColour(vWorld.y), sky = skyColour(vWorld.y);
  vec3 pale = pow(uStone, vec3(0.6));
  vec3 c;
  float lit = sunAt(vWorld);
  if (gl_FrontFacing) {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(cameraPosition - vWorld);
    vec2 h = (vLocal.xy - uInside.xy) / uInside.zw;
    // The light gathers where the sun leaves it again, and along the edges.
    float away = clamp(0.5 - 0.36 * dot(h, normalize(uSun.xy)), 0.0, 1.0);
    float edge = pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 1.4);
    vec3 deep = uStone * mix(vec3(0.34), uStone, 0.6) * (sky * 1.2 + sun * 0.8);
    vec3 glow = mix(uStone, pale, 0.42) * (sky * 0.62 + sun * 1.55 * mix(0.4, 1.0, lit));
    c = mix(deep, glow, clamp(pow(away, 1.6) + edge * 0.45, 0.0, 1.0));
    // Just under the surface it is paler.
    c = mix(c, mix(uStone, pale, 0.7) * (sky + sun * lit) * 1.05, 0.55 * exp(over / (uInside.w * 0.05)));
  } else c = mix(pale, vec3(1.0), 0.22) * (sky + sun * mix(0.3, 1.0, lit));
  color = vec4(toDisplay(c * (1.0 + uShine)), 1.0);
}
`;

const GLASS = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec3 cameraPosition;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
in float vOpen;
out vec4 color;
${LIGHT_GLSL}
${MIRROR_GLSL}
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float nv = clamp(dot(n, v), 0.0, 1.0);
  vec3 r = reflect(-v, n);
  float f = 0.05 + 0.95 * pow(1.0 - nv, 5.0);
  vec3 c = mirror(vWorld, r, 0.03) * f;
  float d = 1.0 - dot(r, uSun);
  c += sunColour(vWorld.y) * sunAt(vWorld) * 7.0 * exp(-d / 0.0016);
  // Thick at the rim, it takes a little of what is behind.
  float veil = clamp(0.05 + 0.5 * pow(1.0 - nv, 2.2), 0.0, 1.0);
  color = vec4(toDisplay(c) + skyColour(vWorld.y) * 0.35 * veil, veil);
}
`;

const NOTHING = /* glsl */ `
precision highp float;
out vec4 color;
void main() { color = vec4(1.0); }
`;

// The light that lands here came from this much silver.
const GLOW = /* glsl */ `
precision highp float;
uniform float uTexel;  // area of one texel on the wall
in vec3 vFrom;
in vec2 vHow;
out vec4 color;
void main() {
  if (vHow.x < 0.0) discard;
  float area = length(cross(dFdx(vFrom), dFdy(vFrom)));
  color = vec4(vec3(min(area / uTexel, 9.0) * vHow.y), 1.0);
}
`;

/** Shared by all glow passes. */
export const glowTexel = { value: 1 };

export interface SilverUniforms {
  uDull: { value: number };
  uShine: { value: number };
}

type Uniforms = Record<string, THREE.IUniform>;

/** The materials a silver shape needs: to be seen, to cast a shadow, to throw light back. */
export function silver(place: string, own: Uniforms = {}, glows = true) {
  const uniforms = { ...light, uDull: { value: 0 }, uShine: { value: 0 }, uTexel: glowTexel, ...own };
  const base = { glslVersion: THREE.GLSL3, uniforms } as const;
  return {
    uniforms: uniforms as typeof uniforms & SilverUniforms,
    show: new THREE.RawShaderMaterial({ ...base, vertexShader: vertex(place, 'show'), fragmentShader: SHOW }),
    depth: new THREE.RawShaderMaterial({ ...base, vertexShader: vertex(place, 'depth'), fragmentShader: NOTHING, side: THREE.DoubleSide, colorWrite: false }),
    glow: glows
      ? new THREE.RawShaderMaterial({
          ...base,
          vertexShader: vertex(place, 'glow'),
          fragmentShader: GLOW,
          side: THREE.DoubleSide,
          depthTest: false,
          depthWrite: false,
          transparent: true,
          blending: THREE.CustomBlending,
          blendSrc: THREE.OneFactor,
          blendDst: THREE.OneFactor,
        })
      : undefined,
  };
}

/** A polished stone, or a pearl. */
export function stone(place: string, colour: THREE.ColorRepresentation, pearl: boolean, own: Uniforms = {}) {
  const uniforms = { ...light, uStone: { value: new THREE.Color(colour) }, uPearl: { value: pearl ? 1 : 0 }, uShine: { value: 0 }, ...own };
  const base = { glslVersion: THREE.GLSL3, uniforms } as const;
  return {
    uniforms,
    show: new THREE.RawShaderMaterial({ ...base, vertexShader: vertex(place, 'show'), fragmentShader: STONE }),
    depth: new THREE.RawShaderMaterial({ ...base, vertexShader: vertex(place, 'depth'), fragmentShader: NOTHING, side: THREE.DoubleSide, colorWrite: false }),
  };
}

/** The filling of a bottle, and the bottle. */
export function liquid(place: string, colour: THREE.ColorRepresentation) {
  const uniforms = {
    ...light,
    uStone: { value: new THREE.Color(colour) },
    uShine: { value: 0 },
    uLevel: { value: new THREE.Vector4() },
    uInside: { value: new THREE.Vector4(0, 0, 1, 1) },
  };
  return {
    uniforms,
    show: new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, vertexShader: vertex(place, 'show'), fragmentShader: LIQUID, side: THREE.DoubleSide }),
  };
}

export function glass(place: string) {
  return {
    show: new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { ...light },
      vertexShader: vertex(place, 'show'),
      fragmentShader: GLASS,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
    }),
  };
}

/** For shapes read from a `.cast` file. */
export const CAST_PLACE = /* glsl */ `
in vec3 position;
in vec2 facing;
in float open;
void place(out vec3 world, out vec3 normal, out vec3 local, out float free) {
  vec3 n = vec3(facing, 1.0 - abs(facing.x) - abs(facing.y));
  float t = max(-n.z, 0.0);
  n.xy += vec2(n.x >= 0.0 ? -t : t, n.y >= 0.0 ? -t : t);
  world = (modelMatrix * vec4(position, 1.0)).xyz;
  normal = mat3(modelMatrix) * n;
  local = position;
  free = open;
}
`;

/** For geometries made on the spot. */
const PLAIN_PLACE = /* glsl */ `
in vec3 position;
in vec3 normal;
void place(out vec3 world, out vec3 facing, out vec3 local, out float free) {
  world = (modelMatrix * vec4(position, 1.0)).xyz;
  facing = mat3(modelMatrix) * normal;
  local = position;
  free = 1.0;
}
`;

/** A silver part made on the spot. */
export function silverMesh(geometry: THREE.BufferGeometry) {
  const m = silver(PLAIN_PLACE, {}, false);
  const mesh = new THREE.Mesh(geometry, m.show);
  mesh.frustumCulled = false;
  mesh.userData.depth = m.depth;
  return mesh;
}

/** Let go of a mesh that was made on the spot. */
export function discard(mesh: THREE.Mesh) {
  mesh.geometry.dispose();
  (mesh.material as THREE.Material).dispose();
  mesh.userData.depth?.dispose();
  mesh.userData.glow?.dispose();
  mesh.removeFromParent();
}
