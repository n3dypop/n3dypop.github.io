import * as THREE from 'three';
import { Beads } from '../gl/beads';
import type { P3 } from '../gl/chain';
import { light } from '../gl/light';
import { discard } from '../gl/silver';
import type { Stage } from '../gl/stage';
import { Studs } from '../gl/studs';
import { Wall } from '../gl/wall';
import { Wires } from '../gl/wires';
import type { Daylight } from '../site/daylight';
import { Necklace, type Run } from './necklace';

const WIDTH = 1200;
const HEIGHT = 1000;
const EDGE = 76;

/** The finished necklace in the evening sun, as a picture to keep. */
export async function saveNecklace(stage: Stage, day: Daylight, runs: readonly Run[], cm: number) {
  const scene = new THREE.Scene();
  const beads = new Beads(3000);
  const wires = new Wires(900, 12);
  const studs = new Studs();
  const wall = new Wall(16);
  scene.add(beads.mesh, beads.shade, wires.mesh, studs.mesh, wall.mesh);

  const left: P3 = [150, -160, 4];
  const right: P3 = [WIDTH - 150, -160, 4];
  const count = runs.reduce((sum, r) => sum + r.count, 0);
  const necklace = new Necklace();
  necklace.layout({ left, right, first: 200, tall: 600, bead: count < 160 ? 11 : count < 400 ? 9 : 7.6, z: light.uWallZ.value + 20 });
  necklace.show([{ runs }]);
  beads.begin();
  wires.begin();
  necklace.draw(beads, wires, 0);
  beads.end();
  wires.end();
  studs.put([left, right], 11);
  const pixels = day.borrow(WIDTH, HEIGHT, () => {
    const distance = HEIGHT / 2 / Math.tan((stage.camera.fov * Math.PI) / 360);
    wall.place(WIDTH, HEIGHT, -HEIGHT / 2, distance);
    return stage.picture(scene, WIDTH, HEIGHT);
  });
  for (const m of [beads.mesh, beads.shade, wires.mesh, studs.mesh, wall.mesh]) discard(m);

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const c = canvas.getContext('2d')!;
  c.putImageData(pixels, 0, 0);
  const font = "100 66px 'LINE Seed JP'";
  await document.fonts.load(font, 'n3dypop.github.io 0123456789 cm');
  c.fillStyle = '#2a1424';
  c.textBaseline = 'alphabetic';
  c.font = font;
  c.fillText('n3dypop.github.io', EDGE, HEIGHT - EDGE);
  c.textAlign = 'right';
  c.fillText(`${cm} cm`, WIDTH - EDGE, HEIGHT - EDGE);

  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
  if (!blob) return;
  const name = `n3dypop-${cm}cm.png`;
  // An iPhone puts downloads among the files; from its share sheet the picture can go to the photographs.
  const files = [new File([blob], name, { type: 'image/png' })];
  if ('GestureEvent' in window && matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files })) {
    const settled = await navigator.share({ files }).then(() => true, (e: Error) => e.name === 'AbortError');
    if (settled) return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
