import * as THREE from 'three';
import picture from '../assets/room.webp?inline';

/**
 * What the silver looks into: a room with a tall window and leaves outside, a desk,
 * shelves and a dark doorway. It was built and lit once, by the sky and by the sun, and
 * is kept as one picture. Each row has three grey panels: how much of the sky a spot
 * shows, how much of the sun, and where the window is. The next row is half as large
 * and twice as blurred.
 */

const SIZE = 512;
const STEPS = 6;
/** Blur of the first row; each step doubles it. */
export const SHARP = 0.015;
/** The panels hold square roots, so that the dark keeps its detail. White stands for this much. */
export const WHITE = [2, 3.1, 1] as const;

/**
 * The half of the world in front of the wall, drawn into a disc. It is there when `ready`.
 * The card sorts the panels itself: browsers that guard against being recognised hand
 * nothing but noise to a page that reads a picture.
 */
export function makeRoom(renderer: THREE.WebGLRenderer): { texture: THREE.Texture; ready: Promise<void> } {
  const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter });
  const { texture } = target;
  const rows = Array.from({ length: STEPS }, (_, i) => SIZE >> i);
  texture.mipmaps = rows.map((n) => ({ width: n, height: n })) as unknown as THREE.Texture['mipmaps'];

  const from = new THREE.Texture(new Image());
  from.flipY = from.generateMipmaps = false;
  from.minFilter = THREE.LinearFilter;
  const place = new THREE.Vector2();
  const sort = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3,
    uniforms: { uFrom: { value: from }, uPlace: { value: place } },
    vertexShader: 'in vec3 position; void main() { gl_Position = vec4(position, 1.0); }',
    fragmentShader: /* glsl */ `
precision highp float;
precision highp int;
uniform sampler2D uFrom;
uniform vec2 uPlace; // top and size of the row
out vec4 color;
void main() {
  // The picture has its top first, a texture its bottom.
  ivec2 p = ivec2(gl_FragCoord.x, uPlace.x + uPlace.y - gl_FragCoord.y);
  ivec2 next = ivec2(uPlace.y, 0.0);
  color = vec4(texelFetch(uFrom, p, 0).r, texelFetch(uFrom, p + next, 0).r, texelFetch(uFrom, p + 2 * next, 0).r, 1.0);
}`,
  });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sort);
  const camera = new THREE.Camera();
  const draw = () => {
    let top = 0;
    rows.forEach((n, i) => {
      place.set(top, n);
      target.viewport.set(0, 0, n, n);
      renderer.setRenderTarget(target, 0, i);
      renderer.render(sheet, camera);
      top += n;
    });
    renderer.setRenderTarget(null);
  };

  const read = async () => {
    const img = from.image as HTMLImageElement;
    img.src = picture;
    await img.decode();
    from.needsUpdate = true;
    draw();
    // A card that was taken away comes back empty.
    renderer.domElement.addEventListener('webglcontextrestored', draw);
  };
  return { texture, ready: read() };
}
