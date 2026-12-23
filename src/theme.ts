export const colors = {
  bg: '#f6f5f2',
  card: '#ffffff',
  text: '#1d2125',
  muted: '#6b7078',
  border: '#e3e1dc',
  accent: '#d9480f',
  accentText: '#ffffff',
  danger: '#c92a2a',
  chip: '#efede8',
  chipActive: '#1d2125',
  overlay: 'rgba(0,0,0,0.55)',
};

/** One colour per trip day, cycling. Chosen to stay distinct on a light map. */
export const dayPalette = ['#e8590c', '#1971c2', '#2f9e44', '#9c36b5', '#c2255c', '#0c8599', '#e67700', '#5f3dc4', '#495057', '#a61e4d'];

export const dayColor = (dayIndex: number): string => dayPalette[((dayIndex % dayPalette.length) + dayPalette.length) % dayPalette.length]!;

export const radius = { sm: 6, md: 10, lg: 16 };
