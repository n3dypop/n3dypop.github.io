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

/** The half of the world in front of the wall, drawn into a disc. It is there when `ready`. */
export function makeRoom(): { texture: THREE.DataTexture; ready: Promise<void> } {
  const levels = Array.from({ length: STEPS }, (_, i) => {
    const n = SIZE >> i;
    return { data: new Uint8Array(n * n * 4), width: n, height: n };
  });
  const texture = new THREE.DataTexture(levels[0]!.data, SIZE, SIZE);
  texture.mipmaps = levels as unknown as THREE.DataTexture['mipmaps'];
  texture.generateMipmaps = false;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;

  const read = async () => {
    const img = new Image();
    img.src = picture;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0);
    let top = 0;
    for (const { data, width: n } of levels) {
      const from = g.getImageData(0, top, n * 3, n).data;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          // The picture has its top first, a texture its bottom.
          const to = ((n - 1 - j) * n + i) * 4;
          for (let k = 0; k < 3; k++) data[to + k] = from[(j * n * 3 + k * n + i) * 4]!;
        }
      }
      top += n;
    }
    texture.needsUpdate = true;
  };
  return { texture, ready: read() };
}
