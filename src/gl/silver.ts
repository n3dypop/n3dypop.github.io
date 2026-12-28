import * as THREE from 'three';
import { GRIT_GLSL, LIGHT_GLSL, light } from './light';
import { SHARP, WHITE } from './room';

/**
 * Polished silver, and the stones set in it. A mirror is only as good as what
 * it sees, so the silver looks into a whole room, and behind it at the wall as it
 * really is.
 */

export const MIRROR_GLSL = /* glsl */ `
uniform sampler2D uRoom;
uniform float uHeld;   // 1 for a piece that is held to the light
float band(float x, float a, float b, float s) { return smoothstep(a - s, a + s, x) - smoothstep(b - s, b + s, x); }

// Silver keeps its colour in red light, as eyes see it.
vec3 cooler(vec3 light) {
  float grey = dot(light, vec3(0.35, 0.5, 0.15));
  return mix(light, vec3(grey), 0.66 * smoothstep(0.2, 1.1, (light.r - light.b) / max(grey, 1e-4)));
}

// In the dark, only what hangs in the blade of sun has anything bright to show.
float lamp(vec3 p) {
  if (uDim <= 0.0 || uHeld > 0.5) return 1.0;
  vec2 q = p.xy + uSun.xy * (uWallZ - p.z) / uSun.z - uBeam.xy;
  q.y += q.x * uSlant;
  return mix(1.0, 0.09 + 0.91 * uLamp * rise(uBeam.z + 30.0 - abs(q.x), 60.0) * rise(uBeam.w + 30.0 - abs(q.y), 80.0), uDim);
}

// The room, with its window on the left (side 1) or on the right (side -1).
vec3 room(vec3 r, float side, float lod, vec3 sun, vec3 sky) {
  vec2 q = vec2(r.x * side, r.y) / (1.0 + max(r.z, 0.0));
  vec3 m = textureLod(uRoom, q * 0.5 + 0.5, lod).rgb;
  m *= m * vec3(${WHITE.map((v) => v.toFixed(1)).join(', ')});
  return (sky * m.r + sun * m.g) * mix(vec3(1.0), vec3(0.976, 1.0, 1.072), m.b);
}

// What the silver sees from p in the direction r. s: how blurred, 0 is a mirror.
vec3 mirror(vec3 p, vec3 r, float s) {
  vec3 sun = cooler(sunColour(p.y)) * lamp(p);
  vec3 sky = cooler(skyColour(p.y));
  float gain = waking(sun + sky);
  // The window is on the sunny side; towards noon it moves over.
  float lod = log2(max(s, ${SHARP}) / ${SHARP});
  vec3 front = mix(room(r, 1.0, lod, sun, sky), room(r, -1.0, lod, sun, sky), smoothstep(-0.22, 0.22, uSun.x));

  // The rim shows the wall right behind: bright where the sun lands, deep where the silver shades it.
  float far = min((uWallZ - p.z) / min(r.z, -0.05), 420.0);
  vec2 q = p.xy + r.xy * far;
  float lit = sunOnWall(q) * shadowAt(vec3(q, uWallZ), vec3(0.0));
  // Where a pixel holds a lot of wall, what it shows is the mean.
  lit = mix(lit, 0.5, smoothstep(5.0, 40.0, length(fwidth(q))));
  float close = 1.0 - smoothstep(0.0, 260.0, far);
  float under = 0.5 - 0.5 * dot(normalize(r.xy + 1e-4), normalize(uSun.xy + 1e-4));
  vec3 wall = sky * mix(0.92, mix(0.62, 0.30, under), close) + sun * lit * mix(1.0, 0.80, close);
  // Its last line is drawn darker, or silver would be lost on a pale wall. Thin wire is nearly all rim.
  wall *= 1.0 - mix(0.34, 0.68, smoothstep(0.04, 0.2, s)) * (1.0 - smoothstep(-0.95, -0.35, r.z));
  float turn = 0.05 + max(s, 0.7 * fwidth(r.z));
  return mix(wall, front * gain, smoothstep(-turn, turn, r.z));
}

// The window alone, as polished stone shows it.
float glint(vec3 r, float s) {
  vec2 q = vec2(r.x, r.y) / (1.0 + max(r.z, 0.0));
  float lod = log2(max(s, ${SHARP}) / ${SHARP});
  float left = textureLod(uRoom, q * 0.5 + 0.5, lod).b;
  float right = textureLod(uRoom, vec2(0.5 - q.x * 0.5, q.y * 0.5 + 0.5), lod).b;
  float w = mix(left, right, smoothstep(-0.22, 0.22, uSun.x));
  return w * w * smoothstep(-0.05, 0.1, r.z);
}
`;

/** Every shape says where a point is and how it faces: `place()`. */
const vertex = (place: string, mode: 'show' | 'depth' | 'glow' | 'stain') => /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform mat4 modelMatrix;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
${mode === 'glow' ? `uniform vec4 uView;\n${LIGHT_GLSL}` : ''}${mode === 'stain' ? LIGHT_GLSL : ''}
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
      : mode === 'stain'
        ? /* glsl */ `
// A point is drawn where its shadow falls.
out vec3 vWorld;
out vec3 vLocal;
out vec2 vWall;
out float vFace;
void main() {
  vec3 world, normal, local;
  float open;
  place(world, normal, local, open);
  vWorld = world;
  vLocal = local;
  vFace = dot(normalize(normal), uSun);
  vWall = world.xy - uSun.xy / uSun.z * (world.z - uWallZ);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWall, uWallZ + 0.6, 1.0);
}`
        : /* glsl */ `
// Instead of where it is, a point is drawn where its reflection meets the wall.
out vec3 vFrom;
out vec3 vHow;
void main() {
  vec3 world, normal, local;
  float open = 1.0;
  place(world, normal, local, open);
  normal = normalize(normal);
  vec3 r = reflect(-uSun, normal);
  vec2 hit = world.xy + r.xy * (uWallZ - world.z) / min(r.z, -0.1);
  vFrom = world;
  float face = dot(normal, uSun);
  float lit = uDim < 1.0 ? daylight(world.xy + uSun.xy * (uWallZ - world.z) / uSun.z) : 0.0;
  vHow = vec3(face, max(face, 0.0) * smoothstep(0.35, 0.9, open) * smoothstep(0.1, 0.28, -r.z) / uSun.z, lit);
  gl_Position = vec4((hit - uView.xy) / uView.zw * 2.0 - 1.0, 0.0, 1.0);
}`
}
`;

/**
 * On the way into the dark a thing thins out, pixel by pixel. Where derivatives are taken
 * this comes last, for a pixel that has gone leaves its neighbours without them.
 */
const GONE = '  if (uHeld < 0.5 && uAway > grit(gl_FragCoord.xy)) discard;';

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
  float s = clamp(0.012 + bend * 0.5, 0.0, 0.5);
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
  // The sun itself, and the web of fine scratches on worn silver that spreads it a little.
  float hot = mix(1.0, 0.1, dull) * min(26.0, 0.030 / k) * exp(-d / k) + 0.55 * exp(-d / 0.012) + 0.16 * exp(-d / 0.07);
  c += cooler(sunColour(vWorld.y)) * lit * free * hot;
  c *= 1.0 + uShine;
  color = vec4(toDisplay(c) + (grit(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
${GONE}
}
`;

const STONE = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec3 cameraPosition;
uniform vec3 uStone;
uniform float uKind;   // 0 clear, 1 pearl, 2 opal
uniform float uShine;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
in float vOpen;
out vec4 color;
${LIGHT_GLSL}
${MIRROR_GLSL}
vec3 chance(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yxz + 33.33);
  return fract((q.xxy + q.yzz) * q.zyx);
}
// What makes an opal: patches of fine sheets, each lying its own way. Light that meets one right comes back in one pure colour.
vec3 fire(vec2 q, vec3 n, vec3 h) {
  q += 0.20 * sin(q.yx * 2.9 + 1.3) + 0.09 * sin(q.yx * 7.3 + 0.6);
  vec2 cell = floor(q), id = cell;
  float a = 9.0, b = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 at = cell + vec2(x, y);
    vec2 to = at + 0.1 + 0.8 * chance(at).xy - q;
    float d = dot(to, to);
    if (d < a) { b = a; a = d; id = at; } else b = min(b, d);
  }
  vec3 lie = chance(id + 17.0);
  float meets = dot(normalize(n + 1.1 * (lie - 0.5)), h);
  // Mostly blue and green, seldom orange and red.
  float hue = 0.27 + 0.72 * lie.z * sqrt(lie.z) + 0.5 * (1.0 - meets) + 0.10 * (sqrt(b) - sqrt(a));
  vec3 pure = 0.5 + 0.5 * cos(6.2832 * (hue + vec3(0.0, 0.33, 0.67)));
  float along = dot(q, lie.xy - 0.5) * 54.0;
  float sheets = 1.0 + 0.28 * sin(along) * (1.0 - smoothstep(0.7, 2.2, fwidth(along)));
  return pure * pure * sheets * smoothstep(0.66, 0.98, meets) * smoothstep(0.0, 0.34, sqrt(b) - sqrt(a));
}
void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(cameraPosition - vWorld);
  float nv = clamp(dot(n, v), 0.0, 1.0);
  float s = clamp(0.012 + length(fwidth(n)) * 0.4, 0.0, 0.5);
  vec3 sun = sunColour(vWorld.y) * lamp(vWorld), sky = skyColour(vWorld.y);
  float gain = waking(sun + sky);
  sun *= gain;
  sky *= gain;
  float lit = sunAt(vWorld) * shadowAt(vWorld, n);
  float in_ = mix(0.42, 1.0, lit);
  float free = mix(0.45, 1.0, vOpen);
  vec3 r = reflect(-v, n);
  // How much light gathers at the far side.
  float gather = pow(clamp(dot(n, normalize(vec3(-uSun.xy * 1.15, 0.55))), 0.0, 1.0), 2.6);
  // How much of the skin is mirror, how blurred that is, and how bright the window stands on it.
  float skin = 0.03 + 0.95 * pow(1.0 - nv, 5.0), blur = s, window = mix(0.42, 0.75, lit), soft = max(s, 0.02);
  // A flat stone would show the window all over and hide its colour. It is coated, as a lens is, and shows it in that colour.
  vec3 coat = mix(uStone, vec3(1.0), smoothstep(0.05, 0.1, length(fwidth(n)) / max(length(fwidth(vLocal)), 1e-4)));
  vec3 c;
  if (uKind > 1.5) {
    // Milk that lets the light through, with fire at two depths.
    vec3 h = normalize(v + uSun);
    vec2 q = vLocal.xy - v.xy * 0.8 * nv;
    c = uStone * (sky * (0.98 + 0.24 * n.y) + sun * in_ * (0.42 + 0.9 * gather));
    vec3 glow = fire(q * 1.15, n, h) + 0.7 * fire(vLocal.yx * 2.1 - v.yx * 1.6 + 5.0, n, h);
    c = c * (1.0 - 0.45 * min(1.0, glow.r + glow.g + glow.b)) * free + glow * (sky * 0.9 + sun * 1.3 * in_);
  } else if (uKind > 0.5) {
    // Nacre: white all through, with a breath of pink and green on the skin.
    float wrap = clamp((dot(n, uSun) + 0.5) / 1.5, 0.0, 1.0);
    vec3 body = uStone * (sky * (1.02 + 0.30 * n.y) + sun * wrap * wrap * mix(0.55, 1.35, lit));
    vec3 nacre = 0.5 + 0.5 * cos(4.6 * nv + vec3(0.2, 2.1, 3.6));
    c = body * mix(vec3(1.0), 0.88 + 0.26 * nacre, 0.6) * free;
    skin = 0.14 + 0.45 * pow(1.0 - nv, 3.0);
    blur = max(s, 0.24);
    window = 0.34;
    soft = max(s, 0.06);
  } else {
    // Thin stone is pale, thick stone deep.
    vec3 pale = pow(uStone, vec3(0.55));
    vec3 deep = uStone * mix(vec3(0.22), uStone, 0.55);
    // Bands, as in agate, lie deeper than the skin and shift against it.
    vec3 q = vLocal - v * (0.9 * nv);
    q += 0.55 * sin(q.yzx * 0.9 + 0.7);
    float layer = 0.5 + 0.5 * sin(q.y * 2.4 + q.x * 0.9 + 1.3 * sin(q.x * 0.7 + q.z));
    c = mix(pale * 0.62, deep, smoothstep(0.05, 0.85, nv)) * (sky * 1.1 + sun * 0.7 * in_);
    c += pale * (sky * 0.45 + sun * 1.35 * in_) * gather;
    c *= mix(0.80, 1.16, layer) * free;
  }
  c = mix(c, mirror(vWorld, r, blur), skin);
  c += (sun + sky) * glint(r, soft) * window * coat;
  float d = 1.0 - dot(r, uSun);
  float k = 0.0016 + s * s * 1.6;
  c += sun * lit * min(9.0, 0.012 / k) * exp(-d / k);
  c *= 1.0 + uShine;
  color = vec4(toDisplay(c) + (grit(gl_FragCoord.xy) - 0.5) / 255.0, 1.0);
${GONE}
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
uniform float uHeld;
in vec3 vWorld;
in vec3 vNormal;
in vec3 vLocal;
in float vOpen;
out vec4 color;
${LIGHT_GLSL}
float line(float x, float at, float wide) { x = (x - at) / wide; return exp(-x * x); }
void main() {
${GONE}
  vec2 h = (vLocal.xy - uInside.xy) / uInside.zw;
  float side = 1.0 - min(abs(h.x), 1.0), foot = 1.0 + h.y;
  // How far below the surface, in depths of the hollow. It climbs a little where it meets the glass.
  float under = (uLevel.y + (vWorld.x - uLevel.x) * uLevel.z - vWorld.y) / uLevel.w + 0.10 * exp(-side / 0.05);
  if (under < 0.0) discard;
  vec3 sun = sunColour(vWorld.y), sky = skyColour(vWorld.y);
  vec3 pale = pow(uStone, vec3(0.6));
  vec3 c;
  float lit = sunAt(vWorld);
  if (gl_FrontFacing) {
    vec3 n = normalize(vNormal);
    vec3 v = normalize(cameraPosition - vWorld);
    // Clear through and through: the wall behind it, bent, and coloured by the way the light takes.
    vec3 into = refract(-v, normalize(vec3(n.xy + h * vec2(0.10, 0.06), n.z)), 0.75);
    vec2 q = vWorld.xy + into.xy * (uWallZ - vWorld.z) / min(into.z, -0.25);
    float sunny = sunOnWall(q) * shadowAt(vec3(q, uWallZ), vec3(0.0, 0.0, 1.0));
    float thick = mix(0.35, 1.0, smoothstep(0.0, 0.42, side)) * mix(0.55, 1.0, smoothstep(0.0, 0.35, foot));
    c = (sky * 0.92 + sun * sunny * 1.05) * pow(uStone * 1.04, vec3(0.16 + 1.02 * thick));
    // Sun that went in at the top is caught inside and gathers low, on the far side.
    vec2 pool = h + normalize(uSun.xy) * 0.72;
    c += mix(uStone, pale, 0.55) * sun * lit * (0.16 + 0.85 * exp(-dot(pool, pool) * 2.1));
    // Along the sides everything is bent away: a dark line, and a bright one beside it.
    c *= 1.0 - 0.55 * line(side, 0.045, 0.022);
    c += pale * (sky + sun * lit) * 0.55 * line(side, 0.105, 0.022);
    // The surface seen from the side is a lens: dark, with light along its upper edge.
    c *= 1.0 - 0.42 * line(under, 0.115, 0.045);
    c = mix(c, mix(pale, vec3(1.0), 0.45) * (sky + sun * mix(0.5, 1.0, lit)), 0.85 * (1.0 - smoothstep(0.012, 0.055, under)));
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
${GONE}
}
`;

// A shadow. It thins out with what it belongs to.
const SHADE = /* glsl */ `
precision highp float;
uniform float uAway;
uniform float uHeld;
out vec4 color;
${GRIT_GLSL}
void main() {
${GONE}
  color = vec4(1.0);
}
`;

// What a stone or a liquid lets through lands in its own shadow, coloured.
const STAIN = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec3 uStone;
uniform vec4 uLevel;
uniform float uHeld;
in vec3 vWorld;
in vec3 vLocal;
in vec2 vWall;
in float vFace;
out vec4 color;
${LIGHT_GLSL}
void main() {
${GONE}
  bool liquid = uLevel.w > 0.0;
  if (vFace < 0.02 || (liquid && vWorld.y - uLevel.y - (vWorld.x - uLevel.x) * uLevel.z > 0.0)) discard;
  float lit = sunOnWall(vWall) * shadowAt(vec3(vWall, uWallZ), vec3(0.0, 0.0, 1.0));
  if (lit < 0.004) discard;
  // A stone gathers the light in the middle, a liquid in slow ripples.
  float ripple = 0.5 + 0.5 * sin(vLocal.x * 2.1 + 1.7 * sin(vLocal.y * 1.6 + uTime * 0.7) + uTime * 0.4);
  float focus = liquid ? 0.80 + 0.75 * pow(ripple, 3.0) : 0.20 + 1.7 * pow(vFace, 5.0);
  float edge = smoothstep(0.02, 0.35, vFace);
  vec3 dye = pow(uStone, vec3(0.5));
  vec3 sun = sunColour(vWall.y), sky = skyColour(vWall.y);
  vec3 was = toDisplay(sky + sun * lit);
  vec3 now = toDisplay(sky * mix(vec3(1.0), dye / max(1e-3, max(dye.r, max(dye.g, dye.b))), 0.55 * edge) + sun * lit * mix(vec3(1.0), dye * focus, edge));
  vec3 part = now / max(was, 1e-3);
  float k = min(1.0, min(part.r, min(part.g, part.b)));
  color = vec4(now - was * k, k);
}
`;

// The light that lands here came from this much silver.
const GLOW = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform float uTexel;  // area of one texel on the wall
uniform float uHeld;
in vec3 vFrom;
in vec3 vHow;
out vec4 color;
${LIGHT_GLSL}
void main() {
  float area = length(cross(dFdx(vFrom), dFdy(vFrom)));
  if (vHow.x < 0.0) discard;
  // The edges of the blade are too sharp to be told at the corners of a triangle.
  float lit = uDim > 0.0 ? mix(vHow.z, blade(vFrom.xy + uSun.xy * (uWallZ - vFrom.z) / uSun.z), uDim) : vHow.z;
  color = vec4(vec3(min(area / uTexel, 9.0) * vHow.y * lit * (1.0 - uAway * (1.0 - uHeld))), 1.0);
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
  const uniforms = { ...light, uHeld: { value: 0 }, uDull: { value: 0 }, uShine: { value: 0 }, uTexel: glowTexel, ...own };
  const base = { glslVersion: THREE.GLSL3, uniforms } as const;
  return {
    uniforms: uniforms as typeof uniforms & SilverUniforms,
    show: new THREE.RawShaderMaterial({ ...base, vertexShader: vertex(place, 'show'), fragmentShader: SHOW }),
    depth: new THREE.RawShaderMaterial({ ...base, vertexShader: vertex(place, 'depth'), fragmentShader: SHADE, side: THREE.DoubleSide, colorWrite: false }),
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

/** A polished stone (0), a pearl (1) or an opal (2). */
export function stone(place: string, colour: THREE.ColorRepresentation, kind: 0 | 1 | 2, own: Uniforms = {}) {
  const uniforms = { ...light, uHeld: { value: 0 }, uStone: { value: new THREE.Color(colour) }, uKind: { value: kind }, uShine: { value: 0 }, ...own };
  const base = { glslVersion: THREE.GLSL3, uniforms } as const;
  return {
    uniforms,
    show: new THREE.RawShaderMaterial({ ...base, vertexShader: vertex(place, 'show'), fragmentShader: STONE }),
    depth: new THREE.RawShaderMaterial({ ...base, vertexShader: vertex(place, 'depth'), fragmentShader: SHADE, side: THREE.DoubleSide, colorWrite: false }),
  };
}

/** The filling of a bottle, and the bottle. */
export function liquid(place: string, colour: THREE.ColorRepresentation, own: Uniforms = {}) {
  const uniforms = {
    ...light,
    uHeld: { value: 0 },
    uStone: { value: new THREE.Color(colour) },
    uShine: { value: 0 },
    uLevel: { value: new THREE.Vector4() },
    uInside: { value: new THREE.Vector4(0, 0, 1, 1) },
    ...own,
  };
  return {
    uniforms,
    show: new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, uniforms, vertexShader: vertex(place, 'show'), fragmentShader: LIQUID, side: THREE.DoubleSide }),
  };
}

/** The coloured light behind a stone, or behind a liquid that stands at `uLevel`. */
export function stain(place: string, colour: THREE.ColorRepresentation, own: Uniforms = {}) {
  return {
    show: new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { ...light, uHeld: { value: 0 }, uStone: { value: new THREE.Color(colour) }, uLevel: { value: new THREE.Vector4(0, 0, 0, 0) }, ...own },
      vertexShader: vertex(place, 'stain'),
      fragmentShader: STAIN,
      side: THREE.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.SrcAlphaFactor,
    }),
  };
}

export function glass(place: string, own: Uniforms = {}) {
  return {
    show: new THREE.RawShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { ...light, uHeld: { value: 0 }, ...own },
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
