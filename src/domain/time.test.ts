import { describe, expect, it } from 'vitest';

import { centroid } from './geo';
import { compareInstants, formatOffset, localDay, localTime } from './time';

describe('time', () => {
  it('groups by the local day at the original place', () => {
    // 23:30 UTC on the 14th is already the 15th in Tokyo (+09:00)...
    expect(localDay('2026-07-14T23:30:00.000Z', 540)).toBe('2026-07-15');
    expect(localTime('2026-07-14T23:30:00.000Z', 540)).toBe('08:30');
    // ...and still the 14th in New York (-04:00).
    expect(localDay('2026-07-14T23:30:00.000Z', -240)).toBe('2026-07-14');
    expect(formatOffset(-210)).toBe('-03:30');
  });

  it('sorts nulls last', () => {
    const xs = [null, '2026-07-15T00:00:00Z', '2026-07-14T00:00:00Z'];
    expect([...xs].sort(compareInstants)).toEqual(['2026-07-14T00:00:00Z', '2026-07-15T00:00:00Z', null]);
  });

  it('centroid works across the antimeridian', () => {
    const c = centroid([
      { lat: -17, lon: 179 },
      { lat: -17, lon: -179 },
    ])!;
    expect(Math.abs(c.lon)).toBeCloseTo(180, 0);
  });
});
