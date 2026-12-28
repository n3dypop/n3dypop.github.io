import type { Gem } from '../gl/cast';

/** The stone a work is set with goes by its main language. */
export const GEMS = {
  rust: { colour: '#d4552a' },
  javascript: { colour: '#e0a21c' },
  python: { colour: '#5f9a6a' },
  cpp: { colour: '#8d4fa3' },
  documents: { colour: '#f3ebe8', pearl: true },
} as const satisfies Record<string, Gem>;

export type GemName = keyof typeof GEMS;
