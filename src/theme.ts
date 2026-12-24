import { Platform } from 'react-native';

/** Warm, paper-like palette ("travel journal"). */
export const colors = {
  bg: '#f5ede1',
  card: '#fffaf2',
  /** Slightly darker paper, for wells and placeholders. */
  paper: '#efe4d3',
  text: '#2e2520',
  muted: '#7b6a5b',
  border: '#e6d8c4',
  accent: '#c0532a',
  accentSoft: '#fbe3d3',
  accentText: '#ffffff',
  danger: '#b3261e',
  chip: '#efe3d1',
  chipActive: '#3b2f28',
  overlay: 'rgba(30,20,12,0.55)',
};

/** Serif for titles (journal feel); system sans for everything else. */
export const fonts = {
  serif: Platform.select({
    web: "'Iowan Old Style', 'Palatino Linotype', Palatino, 'Book Antiqua', Georgia, serif",
    ios: 'Georgia',
    default: 'serif',
  }),
};

/** Type scale (bigger than platform defaults on purpose: easy to read). */
export const type = { xs: 13, sm: 15, md: 17, lg: 20, xl: 24, xxl: 30 };

/** One colour per trip day, cycling. Chosen to stay distinct on a light map. */
export const dayPalette = ['#e8590c', '#1971c2', '#2f9e44', '#9c36b5', '#c2255c', '#0c8599', '#e67700', '#5f3dc4', '#495057', '#a61e4d'];

export const dayColor = (dayIndex: number): string => dayPalette[((dayIndex % dayPalette.length) + dayPalette.length) % dayPalette.length]!;

export const radius = { sm: 8, md: 14, lg: 20 };

/** Soft warm shadow for cards floating on paper. */
export const shadow = {
  shadowColor: '#5a3e2b',
  shadowOpacity: 0.1,
  shadowRadius: 14,
  shadowOffset: { width: 0, height: 4 },
  elevation: 3,
} as const;
