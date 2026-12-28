import * as THREE from 'three';
import { LIGHT_GLSL, light } from './light';
import { MIRROR_GLSL } from './silver';

/** Amethyst, carnelian, jade, pearl, silver. */
export const SILVER = 4;

const TINTS = ['#8f55b5', '#de5224', '#4fa06d', '#f3ebe8', '#ffffff'].map((c) => new THREE.Color(c));

const HEAD = /* glsl */ `
precision highp float;
precision highp int;
precision highp sampler2D;
uniform vec3 uTint[5];
${LIGHT_GLSL}

// The evening sun is red, and a green stone in red light would be brown. Eyes make up for it.
vec3 fair(vec3 light) { return mix(light, vec3(dot(light, vec3(0.35, 0.5, 0.15))), 0.66); }
`;

const VERTEX = /* glsl */ `
precision highp float;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
in vec3 position;
in vec4 place;
in vec4 turn;
in vec2 look;
in vec4 near;
in vec4 nearer;
out vec3 vWorld;
flat out vec4 vPlace;
flat out vec4 vTurn;
flat out vec2 vLook;
flat out vec4 vNear;
flat out vec4 vNearer;
void main() {
  vPlace = place;
  vTurn = turn;
  vLook = look;
  vNear = near;
  vNearer = nearer;
  vec3 to = normalize(cameraPosition - place.xyz);
  vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), to));
  vWorld = place.xyz + (side * position.x + cross(to, side) * position.y) * (place.w * 1.01 + 1.5);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

// Each bead is one square; the ball in it is found by looking for it.
const FRAGMENT = /* glsl */ `
${HEAD}
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 cameraPosition;
in vec3 vWorld;
flat in vec4 vPlace;
flat in vec4 vTurn;
flat in vec2 vLook;
flat in vec4 vNear;
flat in vec4 vNearer;
out vec4 color;
${MIRROR_GLSL}

vec3 spin(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 unspin(vec4 q, vec3 v) { return spin(vec4(-q.xyz, q.w), v); }

// Cut like a gem: the face a point of the ball belongs to, and how near it is to the next one.
vec3 cut(vec3 m, out float edge) {
  vec3 a = abs(m);
  vec3 one = a * 0.982;
  vec3 two = vec3(a.x + a.y, a.y + a.z, a.z + a.x) * 0.7071;
  float three = (a.x + a.y + a.z) * 0.57735 * 1.012;
  vec3 four = (a + (a.x + a.y + a.z)) * 0.40825;
  vec3 face = vec3(1.0, 0.0, 0.0);
  float best = one.x, next = 0.0;
#define TRY(v, f) if ((v) > best) { next = best; best = (v); face = (f); } else next = max(next, (v));
  TRY(one.y, vec3(0.0, 1.0, 0.0))
  TRY(one.z, vec3(0.0, 0.0, 1.0))
  TRY(two.x, vec3(0.7071, 0.7071, 0.0))
  TRY(two.y, vec3(0.0, 0.7071, 0.7071))
  TRY(two.z, vec3(0.7071, 0.0, 0.7071))
  TRY(three, vec3(0.57735))
  TRY(four.x, vec3(0.8165, 0.40825, 0.40825))
  TRY(four.y, vec3(0.40825, 0.8165, 0.40825))
  TRY(four.z, vec3(0.40825, 0.40825, 0.8165))
  edge = best - next;
  return face * sign(m + 1e-5);
}

// How much of the light four neighbours of the same size take away.
float crowd(vec3 n, vec4 near) {
  vec4 a = (floor(near) - 1.0) * ${((Math.PI * 2) / 1023).toFixed(8)};
  vec4 d = n.x * cos(a) + n.y * sin(a);
  return dot(max(vec4(0.0), 2.0 * d - 1.0) / pow(5.0 - 4.0 * d, vec4(1.5)) * step(1.0, near), fract(near));
}

void main() {
  vec3 ray = normalize(vWorld - cameraPosition);
  vec3 from = cameraPosition - vPlace.xyz;
  float r = vPlace.w;
  float along = -dot(from, ray);
  float d = length(from + ray * along);
  float px = length(dFdx(vWorld));
  float cover = clamp((r - d) / px + 0.5, 0.0, 1.0);
  if (cover <= 0.0 || uAway > grit(gl_FragCoord.xy)) discard;
  float h = sqrt(max(r * r - d * d, 0.0));
  vec3 p = from + ray * (along - h);
  vec3 n = normalize(p);
  vec3 world = vPlace.xyz + p;
  vec4 clip = projectionMatrix * viewMatrix * vec4(world, 1.0);
  gl_FragDepth = clip.z / clip.w * 0.5 + 0.5;

  int kind = int(vLook.x + 0.5);
  vec3 tint = uTint[kind];
  vec3 m = unspin(vTurn, n);
  float nv = clamp(-dot(n, ray), 0.0, 1.0);
  float s = clamp(0.03 + 0.42 * px / r, 0.0, 0.5);

  vec3 sun = fair(sunColour(world.y));
  vec3 sky = fair(skyColour(world.y));
  float gain = waking(sun + sky) * 1.12;
  sun *= gain;
  sky *= gain;
  float lit = sunAt(world) * shadowAt(world, n);
  float in_ = mix(0.5, 1.0, lit);
  vec3 pale = pow(tint, vec3(0.55));
  vec3 deep = tint * mix(vec3(0.24), tint, 0.5);
  // The light goes in at the top and gathers at the far side.
  vec3 far = normalize(vec3(-uSun.xy * 1.15, 0.55));
  float gather = clamp(dot(n, far), 0.0, 1.0);

  // Each stone says what shines from within, how it faces, and how much and how blurred it mirrors.
  vec3 c = vec3(0.0), shape = n;
  float shine = 0.0, blur = s, pane = 0.0;
  float wrap = clamp((dot(n, uSun) + 0.55) / 1.55, 0.0, 1.0);
  if (kind == ${SILVER}) shine = 0.96;
  else if (kind == 3) {
    vec3 nacre = 0.5 + 0.5 * cos(4.6 * nv + vec3(0.2, 2.1, 3.6));
    c = tint * (sky * (1.16 + 0.34 * n.y) + sun * wrap * wrap * mix(0.86, 1.4, lit)) * mix(vec3(1.0), 0.85 + 0.30 * nacre, 0.75);
    shine = 0.13 + 0.42 * pow(1.0 - nv, 3.0);
    c *= 1.0 - shine * 0.6;
    blur = max(s, 0.22);
    pane = 0.34;
  } else if (kind == 2) {
    // A melon: ribs that run from hole to hole.
    float a = atan(m.z, m.y) * 9.0 / 6.2831853;
    float u = fract(a) - 0.5;
    float rim = smoothstep(0.02, 0.34, 1.0 - abs(m.x));
    shape = spin(vTurn, normalize(m + vec3(0.0, -m.z, m.y) * u * 1.5 * rim));
    float groove = 1.0 - 0.62 * rim * smoothstep(0.26, 0.5, abs(u));
    wrap = clamp((dot(shape, uSun) + 0.5) / 1.5, 0.0, 1.0);
    c = mix(tint, pale, 0.38) * (sky * (1.0 + 0.3 * shape.y) + sun * (0.22 + 1.1 * wrap) * in_);
    c = (c + pale * sun * 0.5 * in_ * pow(gather, 2.4)) * groove;
    shine = 0.03 + 0.5 * pow(1.0 - nv, 5.0);
    blur = max(s, 0.14);
    pane = 0.5 * groove;
  } else if (kind == 1) {
    float edge, back;
    shape = spin(vTurn, cut(m, edge));
    // Through the front face to the faces at the back, which are bright or dark as they lie.
    vec3 inside = refract(ray, shape, 0.66);
    vec3 b = spin(vTurn, cut(unspin(vTurn, normalize(n - 2.0 * inside * dot(n, inside))), back));
    float spark = smoothstep(-0.35, 0.95, dot(b, far));
    float g = clamp(dot(shape, far), 0.0, 1.0);
    float fv = clamp(-dot(shape, ray), 0.0, 1.0);
    c = mix(deep * 0.8, tint * 1.15, spark) * (sky * 1.25 + sun * 0.8 * in_);
    c += pale * (sky * 0.5 + sun * 1.5 * in_) * (0.75 * g * g + 0.5 * pow(spark, 4.0));
    shine = 0.15 + 0.7 * pow(1.0 - fv, 4.0);
    // The rounded edges catch the light only where they face it.
    float line = 1.0 - smoothstep(0.0, 0.9 * px / r + 0.006, edge);
    c += (sun + sky) * line * 0.15 * smoothstep(0.35, 0.95, dot(n, normalize(vec3(uSun.xy, 0.9))));
  } else {
    c = mix(pale * 0.62, deep, smoothstep(0.05, 0.85, nv)) * (sky * 1.15 + sun * 0.75 * in_);
    c += pale * (sky * 0.5 + sun * 1.35 * in_) * pow(gather, 2.6);
    // Silk in the stone draws a star, which stays with the light while the stone turns.
    vec3 hh = unspin(vTurn, normalize(n + 0.5 * (uSun - ray)));
    vec3 needles = vec3(hh.x, dot(hh.xy, vec2(0.5, 0.866)), dot(hh.xy, vec2(-0.5, 0.866))) / (0.05 + 0.5 * px / r);
    vec3 rays = exp(-needles * needles);
    c += mix(pale, vec3(1.0), 0.45) * (sun * in_ + sky) * 0.62 * (rays.x + rays.y + rays.z) * pow(abs(hh.z), 5.0);
    shine = 0.03 + 0.9 * pow(1.0 - nv, 5.0);
    blur = max(s, 0.09);
    pane = 0.45;
  }

  vec3 bounce = reflect(ray, shape);
  // The hole it is strung by, in a small silver collar.
  float hole = length(m.yz) * r;
  float wide = r * 0.13;
  float collar = (1.0 - smoothstep(wide + r * 0.07, wide + r * 0.07 + px, hole)) * step(7.0, r / px);
  c *= 1.0 - collar;
  shine = mix(shine, 0.96, collar);
  bounce = normalize(mix(bounce, reflect(ray, normalize(n + spin(vTurn, vec3(0.0, m.yz)) * 1.6)), collar));
  c += mirror(world, bounce, mix(blur, 0.12, collar)) * shine;
  c += (sun + sky) * pane * glint(reflect(ray, normalize(mix(n, shape, 0.45))), 0.03) * (1.0 - collar);
  c *= mix(0.10, 1.0, smoothstep(wide, wide + px, hole));
  c *= clamp(1.0 - 0.95 * (crowd(n, vNear) + crowd(n, vNearer)), 0.16, 1.0);

  float dd = 1.0 - dot(bounce, uSun);
  float k = 0.0016 + s * s * 1.6;
  c += sun * lit * min(9.0, 0.012 / k) * exp(-dd / k);
  c += (tint + 0.35) * (sun + sky) * vLook.y * (0.22 + 0.7 * pow(1.0 - nv, 2.0));
  color = vec4(toDisplay(c) + (grit(gl_FragCoord.xy) - 0.5) / 255.0, cover);
}
`;

const SHADE_VERTEX = /* glsl */ `
precision highp float;
uniform mat4 viewMatrix;
uniform mat4 projectionMatrix;
uniform vec3 uSun;
uniform float uWallZ;
in vec3 position;
in vec4 place;
in vec4 turn;
in vec2 look;
out vec2 vAt;
out vec3 vWorld;
flat out float vSoft;
flat out float vKind;
void main() {
  float deep = place.z - uWallZ;
  vec2 u = length(uSun.xy) > 0.01 ? normalize(uSun.xy) : vec2(1.0, 0.0);
  vSoft = 0.05 + (1.0 + 0.013 * deep / uSun.z) / place.w;
  vKind = look.x;
  vAt = position.xy * (1.02 + vSoft);
  vec2 p = place.xy - uSun.xy / uSun.z * deep + (u * vAt.x / uSun.z + vec2(-u.y, u.x) * vAt.y) * place.w;
  vWorld = vec3(p, uWallZ + 0.4);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
}
`;

// What a bead leaves of the sun on the wall: its shadow, and in it the light it lets through.
const SHADE_FRAGMENT = /* glsl */ `
${HEAD}
in vec2 vAt;
in vec3 vWorld;
flat in float vSoft;
flat in float vKind;
out vec4 color;
void main() {
  float d = length(vAt);
  float in_ = 1.0 - smoothstep(1.0 - vSoft, 1.0 + vSoft, d);
  float lit = sunOnWall(vWorld.xy);
  if (in_ * lit < 0.004) discard;
  lit *= shadowAt(vWorld, vec3(0.0, 0.0, 1.0));
  int kind = int(vKind + 0.5);
  vec3 through = pow(uTint[kind], vec3(0.6)) * (0.20 + 1.35 * exp(-d * d * 4.2));
  if (kind == 2) through *= 0.55;
  if (kind == 3) through = vec3(0.10, 0.07, 0.06);
  if (kind == ${SILVER}) through = vec3(0.0);
  vec3 sun = sunColour(vWorld.y), sky = skyColour(vWorld.y);
  vec3 was = toDisplay(sky + sun * lit);
  vec3 now = toDisplay(sky + sun * lit * mix(vec3(1.0), through, in_));
  vec3 part = now / max(was, 1e-3);
  float k = min(1.0, min(part.r, min(part.g, part.b)));
  color = vec4(now - was * k, k);
}
`;

/** Glass, stone and pearl, as many as wanted, in one go. */
export class Beads {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  readonly shade: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.RawShaderMaterial>;
  private readonly place: THREE.InstancedBufferAttribute;
  private readonly turn: THREE.InstancedBufferAttribute;
  private readonly look: THREE.InstancedBufferAttribute;
  private readonly near: THREE.InstancedBufferAttribute;
  private readonly nearer: THREE.InstancedBufferAttribute;
  private n = 0;

  constructor(readonly capacity: number) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.place = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.turn = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 2), 2);
    this.near = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    this.nearer = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4);
    for (const [name, a] of [['place', this.place], ['turn', this.turn], ['look', this.look], ['near', this.near], ['nearer', this.nearer]] as const) {
      a.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, a);
    }
    const uniforms = { ...light, uTint: { value: TINTS } };
    this.mesh = new THREE.Mesh(
      g,
      new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms, transparent: true }),
    );
    this.mesh.renderOrder = 12;
    this.shade = new THREE.Mesh(
      g,
      new THREE.RawShaderMaterial({
        glslVersion: THREE.GLSL3,
        vertexShader: SHADE_VERTEX,
        fragmentShader: SHADE_FRAGMENT,
        uniforms,
        transparent: true,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.SrcAlphaFactor,
      }),
    );
    this.shade.renderOrder = 11;
    this.mesh.frustumCulled = this.shade.frustumCulled = false;
  }

  begin() {
    this.n = 0;
  }

  add(kind: number, x: number, y: number, z: number, r: number, qx: number, qy: number, qz: number, qw: number, glow = 0) {
    if (this.n >= this.capacity || r < 0.05) return;
    const i = this.n++;
    const { array: p } = this.place;
    const { array: t } = this.turn;
    p[i * 4] = x;
    p[i * 4 + 1] = y;
    p[i * 4 + 2] = z;
    p[i * 4 + 3] = r;
    t[i * 4] = qx;
    t[i * 4 + 1] = qy;
    t[i * 4 + 2] = qz;
    t[i * 4 + 3] = qw;
    this.look.array[i * 2] = kind;
    this.look.array[i * 2 + 1] = glow;
    this.near.array.fill(0, i * 4, i * 4 + 4);
    this.nearer.array.fill(0, i * 4, i * 4 + 4);
    this.sides = 0;
  }

  private sides = 0;
  /** A neighbour of the bead just added: in which direction, and how close, up to 1 for touching. */
  beside(angle: number, close: number) {
    if (this.sides > 7 || close <= 0 || this.n >= this.capacity) return;
    const k = this.sides++;
    const turn = angle / (Math.PI * 2);
    (k < 4 ? this.near : this.nearer).array[(this.n - 1) * 4 + (k & 3)] = 1 + Math.floor((turn - Math.floor(turn)) * 1023) + Math.min(close, 1) * 0.96;
  }

  end() {
    for (const a of [this.place, this.turn, this.look, this.near, this.nearer]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, this.n * a.itemSize);
      a.needsUpdate = true;
    }
    this.mesh.geometry.instanceCount = this.n;
    this.mesh.visible = this.shade.visible = this.n > 0;
  }
}
