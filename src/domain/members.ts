// Member helpers shared by repositories and UI.

/** Colours given to new members in turn (distinct on light backgrounds). */
export const MEMBER_COLORS = ['#1971c2', '#e8590c', '#2f9e44', '#9c36b5', '#c2255c', '#0c8599', '#e67700', '#5f3dc4', '#a61e4d', '#495057'];

export const memberColor = (index: number): string =>
  MEMBER_COLORS[((index % MEMBER_COLORS.length) + MEMBER_COLORS.length) % MEMBER_COLORS.length]!;

/** "Anna Nováková" → "AN", "bob" → "B". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

/** Emoji offered as trip icons. */
export const TRIP_ICONS = [
  '🏔️',
  '🥾',
  '⛺',
  '🏕️',
  '🚲',
  '🛶',
  '⛷️',
  '🏖️',
  '🌊',
  '🏝️',
  '🌋',
  '🏞️',
  '🌲',
  '🍂',
  '❄️',
  '☀️',
  '🏰',
  '🏛️',
  '⛪',
  '🌆',
  '🚗',
  '🚐',
  '🚂',
  '✈️',
  '⛵',
  '🚢',
  '🍷',
  '🍕',
  '🍺',
  '🎿',
  '🧗',
  '🎣',
  '🎉',
  '🎂',
  '💍',
  '👨‍👩‍👧',
  '🐕',
  '📸',
  '🗺️',
  '❤️',
];
