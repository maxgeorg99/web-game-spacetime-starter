import type { BiomeId } from './biomes';
import type { Side } from './teams';

/** Keep the two save IDs independent of player-facing names and colors. Each
 * crest is an original 16 × 16 PNG shared by the DOM and the world renderer. */
export const crews = {
  sky: {
    A: { id: 'moon', art: 'crews/moon', accent: '#99e1ff', banner: '#183762' },
    B: { id: 'sun', art: 'crews/sun', accent: '#ffdc72', banner: '#743d18' },
  },
  ocean: {
    A: { id: 'pirates', art: 'crews/pirates', accent: '#ffab9d', banner: '#6f2835' },
    B: { id: 'navy', art: 'crews/navy', accent: '#9feaff', banner: '#154469' },
  },
  volcano: {
    A: { id: 'stone', art: 'crews/stone', accent: '#c4dfef', banner: '#314459' },
    B: { id: 'ember', art: 'crews/ember', accent: '#ffad66', banner: '#7d2a20' },
  },
  highlands: {
    A: { id: 'wolf', art: 'crews/wolf', accent: '#9ee8e3', banner: '#104649' },
    B: { id: 'eagle', art: 'crews/eagle', accent: '#ffdc90', banner: '#663f23' },
  },
} as const satisfies Record<
  BiomeId,
  Record<Side, { id: string; art: string; accent: string; banner: string }>
>;
