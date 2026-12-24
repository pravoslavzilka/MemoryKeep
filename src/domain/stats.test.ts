import { describe, expect, it } from 'vitest';

import { computeOverview, trackKm, type StatItem } from './stats';

const item = (tripId: string, at: string | null, lat: number | null, lon: number | null, kind: StatItem['kind'] = 'photo'): StatItem => ({
  tripId,
  at,
  tz: 120,
  lat,
  lon,
  kind,
});

describe('stats', () => {
  it('measures the track in time order', () => {
    // ~111 km per degree of latitude; input order must not matter.
    const km = trackKm([item('t', '2025-07-14T12:00:00Z', 47, 12), item('t', '2025-07-14T08:00:00Z', 46, 12)]);
    expect(km).toBeGreaterThan(110);
    expect(km).toBeLessThan(112);
  });

  it('computes the dashboard overview', () => {
    const o = computeOverview({
      trips: [
        { id: 'a', startDate: '2025-07-14', endDate: '2025-07-16' },
        { id: 'b', startDate: null, endDate: null },
      ],
      items: [
        item('a', '2025-07-14T08:00:00Z', 46.5, 12.1),
        item('a', '2025-07-14T09:00:00Z', 46.6, 12.1),
        item('a', '2025-07-15T09:00:00Z', 46.6, 12.2, 'video'),
        item('a', '2025-07-15T10:00:00Z', null, null, 'note'),
        item('b', '2024-05-03T10:00:00Z', 38.7, -9.1),
        item('b', '2024-05-04T10:00:00Z', 38.7, -9.1),
      ],
      contributions: [
        { tripId: 'a', personId: 'anna', photos: 2, videos: 0, notes: 1, places: 1, songs: 2 },
        { tripId: 'a', personId: 'bob', photos: 0, videos: 1, notes: 0, places: 0, songs: 0 },
        { tripId: 'b', personId: 'bob', photos: 2, videos: 0, notes: 0, places: 0, songs: 0 },
      ],
      tripMembers: [
        { tripId: 'a', personId: 'anna' },
        { tripId: 'a', personId: 'bob' },
        { tripId: 'b', personId: 'bob' },
      ],
      home: { lat: 48.7, lon: 19.7 },
    });
    expect(o).toMatchObject({ trips: 2, days: 3 + 2, photos: 4, videos: 1, notes: 1, songs: 2 });
    expect(o.members.map((m) => [m.personId, m.score])).toEqual([
      ['anna', 2 + 3 + 2 + 2],
      ['bob', 3],
    ]);
    expect(o.mostTravelled?.personId).toBe('bob');
    expect(o.longestTrip).toEqual({ tripId: 'a', days: 3 });
    expect(o.biggestTrip).toEqual({ tripId: 'a', items: 3 });
    expect(o.busiestDay).toEqual({ tripId: 'a', day: '2025-07-14', count: 2 });
    expect(o.farthestTrip?.tripId).toBe('b');
    expect(o.topYear).toEqual({ year: 2025, trips: 1 });
    expect(o.km).toBeGreaterThan(10);
  });
});
