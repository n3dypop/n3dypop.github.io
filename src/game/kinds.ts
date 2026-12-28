import type { Voice } from '../audio/tones';
import { SILVER } from '../gl/beads';

export { SILVER };

/** The stones of the game, each with its own way of ringing; `gain` makes them equally loud. */
export const KINDS: { ja: string; en: string; voice: Voice; gain: number }[] = [
  { ja: 'アメシスト', en: 'Amethyst', voice: 'bell', gain: 0.95 },
  { ja: 'カーネリアン', en: 'Carnelian', voice: 'pon', gain: 1.24 },
  { ja: 'ひすい', en: 'Jade', voice: 'stone', gain: 1.2 },
  { ja: 'パール', en: 'Pearl', voice: 'pearl', gain: 0.92 },
  { ja: '銀の玉', en: 'Silver', voice: 'chime', gain: 0.88 },
];
