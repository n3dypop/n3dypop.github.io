import type { Stage, StageOptions } from '../gl/stage';

/** A box of the page, in page pixels. */
export interface Box {
  x: number;
  top: number;
  width: number;
  height: number;
}

export const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect();
  return { x: r.left + scrollX, top: r.top + scrollY, width: r.width, height: r.height };
};

export interface Quality extends StageOptions {
  /** Shadow samples on the wall. */
  taps: number;
  /** How finely a link of the chain is bent. */
  bends: number;
  sides: number;
}

export const QUALITY: Record<'full' | 'light', Quality> = {
  full: { shadowSize: 3072, maxDpr: 2, glow: 0.75, taps: 16, bends: 9, sides: 8 },
  light: { shadowSize: 1536, maxDpr: 1.75, glow: 0.75, taps: 9, bends: 6, sides: 6 },
};

/** What every part of the page needs to know. */
export interface Scene {
  stage: Stage;
  quality: Quality;
  /** The visitor asked for less motion. */
  still: boolean;
  width: number;
}

export const isSmall = (scene: Scene) => scene.width <= 700;
