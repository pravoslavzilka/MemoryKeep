import { describe, expect, it } from 'vitest';

import { formatCoord, formatDateRange, formatDayLong, formatDayShort, plural } from './format';

describe('Slovak formatting', () => {
  it('picks the plural form by count', () => {
    expect(plural(1, 'photo')).toBe('1 fotka');
    expect(plural(3, 'photo')).toBe('3 fotky');
    expect(plural(5, 'photo')).toBe('5 fotiek');
    expect(plural(0, 'trip')).toBe('0 výletov');
    expect(plural(2, 'member')).toBe('2 členovia');
    expect(plural(21, 'day')).toBe('21 dní');
  });

  it('formats dates', () => {
    expect(formatDayLong('2025-07-16')).toBe('Streda 16. júla 2025');
    expect(formatDayShort('2025-08-01')).toBe('1. augusta');
    expect(formatDateRange('2025-07-14', '2025-07-16')).toBe('14.–16. júla 2025');
    expect(formatDateRange('2025-06-28', '2025-07-03')).toBe('28. júna – 3. júla 2025');
    expect(formatDateRange('2025-12-30', '2026-01-02')).toBe('30. decembra 2025 – 2. januára 2026');
  });

  it('formats coordinates', () => {
    expect(formatCoord(46.535, 12.01)).toBe('46,5350° s. š., 12,0100° v. d.');
  });
});
